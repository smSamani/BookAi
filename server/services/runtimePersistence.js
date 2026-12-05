import { randomUUID } from "node:crypto";
import { withTransaction } from "../db/transaction.js";
import { createPostgresRepositories } from "../repositories/postgres/index.js";
import { runWithBookingIdempotencyKey } from "./bookingIdempotencyStore.js";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function legacyMessage(message) {
  return {
    id: message.id,
    role: message.senderRole === "customer" ? "customer" : message.senderRole === "admin" ? "admin" : "technician",
    author: message.senderLabel || message.senderRole || "System",
    body: message.body,
    at: message.createdAt,
  };
}

function identifierIsUuid(identifier) {
  return typeof identifier === "string" && UUID_PATTERN.test(identifier);
}

function createBookingReader(repositories) {
  const bookingRepository = repositories.bookingRepository;
  const messageRepository = repositories.messageRepository;

  async function findBooking(identifier) {
    let booking = await bookingRepository.findBookingByReference(identifier);
    if (!booking && identifierIsUuid(identifier)) booking = await bookingRepository.findBookingById(identifier);
    if (!booking) return undefined;
    if (messageRepository) {
      const messages = await messageRepository.listMessagesForBooking(booking.id);
      return { ...booking, messages: (messages || []).map(legacyMessage) };
    }
    return booking;
  }

  async function listBookings(filters = {}) {
    const bookings = await bookingRepository.listBookings(filters);
    if (!messageRepository) return bookings;
    return Promise.all(bookings.map(async (booking) => {
      const messages = await messageRepository.listMessagesForBooking(booking.id);
      return { ...booking, messages: (messages || []).map(legacyMessage) };
    }));
  }

  return { findBooking, listBookings };
}

function createPersistenceErrorContext(error) {
  return {
    cause: error,
    requestId: randomUUID(),
  };
}

export function createRuntimePersistence({ driver, repositories, pool } = {}) {
  if (!repositories) throw new TypeError("Runtime repositories are required.");
  if (driver === "postgres" && (!pool || typeof pool.connect !== "function")) {
    throw new TypeError("A PostgreSQL pool is required for PostgreSQL runtime persistence.");
  }

  const reader = createBookingReader(repositories);

  async function runBookingFlow({ key, fingerprint, input, responseFactory }, activeRepositories = repositories) {
    const idempotencyRepository = activeRepositories.idempotencyRepository;
    const bookingRepository = activeRepositories.bookingRepository;
    const activeReader = createBookingReader(activeRepositories);
    let reservation;
    let createdBooking;
    try {
      reservation = await idempotencyRepository.reserve({ key, fingerprint });
      if (reservation.status !== "reserved") {
        if (reservation.status === "replay") {
          const existing = reservation.record?.bookingId
            ? await activeReader.findBooking(reservation.record.bookingId)
            : reservation.record?.bookingReference
              ? await activeReader.findBooking(reservation.record.bookingReference)
              : undefined;
          if (existing && responseFactory) {
            return { status: "replay", response: await responseFactory(existing) };
          }
          return { status: "replay", response: reservation.response };
        }
        if (reservation.status === "conflict") return { status: "conflict" };
        if (reservation.status === "in_progress") return { status: "in_progress" };
        if (reservation.status === "reconcile") {
          const existing = reservation.record?.bookingId
            ? await bookingRepository.findBookingById(reservation.record.bookingId)
            : await bookingRepository.findBookingByReference(reservation.record?.bookingReference);
          if (!existing) return { status: "in_progress" };
          const response = await responseFactory(await activeReader.findBooking(existing.id));
          await idempotencyRepository.markCompleted({
            key,
            fingerprint,
            response,
            bookingId: existing.id,
            bookingReference: existing.reference,
          });
          return { status: "replay", response };
        }
      }

      createdBooking = await bookingRepository.createBooking(input);
      const response = await responseFactory(await activeReader.findBooking(createdBooking.id));
      await idempotencyRepository.markCompleted({
        key,
        fingerprint,
        response,
        bookingId: createdBooking.id,
        bookingReference: createdBooking.reference,
      });
      return { status: "created", response, booking: createdBooking };
    } catch (error) {
      if (driver === "json" && reservation?.status === "reserved") {
        await idempotencyRepository.markFailed({
          key,
          fingerprint,
          bookingId: createdBooking?.id,
          bookingReference: createdBooking?.reference,
        }).catch(() => undefined);
      }
      throw Object.assign(error, createPersistenceErrorContext(error));
    }
  }

  async function createBooking(input) {
    const { key, fingerprint, bookingInput, responseFactory } = input;
    if (driver === "postgres") {
      return withTransaction(pool, async (client) => {
        const transactionRepositories = createPostgresRepositories({ client });
        return runBookingFlow(
          { key, fingerprint, input: bookingInput, responseFactory },
          transactionRepositories,
        );
      });
    }
    return runWithBookingIdempotencyKey(key, () => runBookingFlow(
      { key, fingerprint, input: bookingInput, responseFactory },
      repositories,
    ));
  }

  async function updateBookingStatus(identifier, input) {
    const booking = await repositories.bookingRepository.updateBookingStatus(identifier, input);
    return booking ? reader.findBooking(booking.id) : undefined;
  }

  async function assignBooking(identifier, input) {
    const booking = await repositories.bookingRepository.assignBooking(identifier, input);
    return booking ? reader.findBooking(booking.id) : undefined;
  }

  async function addBookingMessage(identifier, input) {
    if (driver === "postgres") {
      return withTransaction(pool, async (client) => {
        const transactionRepositories = createPostgresRepositories({ client });
        const transactionReader = createBookingReader(transactionRepositories);
        const booking = await transactionReader.findBooking(identifier);
        if (!booking) return undefined;
        const role = input.role || "customer";
        await transactionRepositories.messageRepository.createMessage({
          id: randomUUID(),
          bookingId: booking.id,
          channel: "website",
          direction: role === "customer" ? "inbound" : "outbound",
          messageType: "text",
          senderRole: role,
          senderLabel: input.author,
          body: input.body,
          status: "received",
        });
        await client.query("UPDATE bookings SET updated_at = $2 WHERE id = $1", [booking.id, new Date().toISOString()]);
        return transactionReader.findBooking(identifier);
      });
    }

    const booking = await reader.findBooking(identifier);
    if (!booking) return undefined;
    await repositories.messageRepository.createMessage({
      bookingId: booking.id,
      channel: "website",
      direction: input.role === "customer" ? "inbound" : "outbound",
      messageType: "text",
      senderRole: input.role,
      senderLabel: input.author,
      body: input.body,
      status: "received",
    });
    return reader.findBooking(identifier);
  }

  async function close() {
    return undefined;
  }

  return Object.freeze({
    driver,
    repositories,
    createBooking,
    findBooking: reader.findBooking,
    listBookings: reader.listBookings,
    updateBookingStatus,
    assignBooking,
    addBookingMessage,
    close,
  });
}
