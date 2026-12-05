import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { assertSafeTestStoragePath } from "../db/testSafety.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const defaultStoragePath = join(__dirname, "..", "storage", "bookings.json");
let storagePath = defaultStoragePath;

export function setBookingStoragePathForTests(filePath) {
  storagePath = assertSafeTestStoragePath(filePath);
}

export function resetBookingStoragePath() {
  storagePath = defaultStoragePath;
}

async function ensureStore() {
  await mkdir(dirname(storagePath), { recursive: true });
  try {
    await readFile(storagePath, "utf8");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    await writeFile(storagePath, "[]\n", "utf8");
  }
}

async function readBookings() {
  await ensureStore();
  const raw = await readFile(storagePath, "utf8");
  return JSON.parse(raw);
}

async function writeBookings(bookings) {
  await ensureStore();
  await writeFile(storagePath, `${JSON.stringify(bookings, null, 2)}\n`, "utf8");
}

function referenceFromDate(date = new Date()) {
  const compactDate = date.toISOString().slice(0, 10).replace(/-/g, "");
  const suffix = randomUUID().slice(0, 6).toUpperCase();
  return `ATA-${compactDate}-${suffix}`;
}

export async function createBooking(payload) {
  const now = new Date().toISOString();
  const booking = {
    id: randomUUID(),
    reference: referenceFromDate(),
    status: "submitted",
    statusHistory: [{ status: "submitted", note: "Booking received.", at: now, actor: "system" }],
    messages: [],
    createdAt: now,
    updatedAt: now,
    ...payload,
  };
  const bookings = await readBookings();
  bookings.push(booking);
  await writeBookings(bookings);
  return booking;
}

export async function getBooking(idOrReference) {
  const bookings = await readBookings();
  return bookings.find((booking) => booking.id === idOrReference || booking.reference === idOrReference);
}

export async function listBookings(filters = {}) {
  const bookings = await readBookings();
  return bookings
    .filter((booking) => {
      if (filters.status && booking.status !== filters.status) return false;
      if (filters.hubCode && booking.serviceArea?.hubCode !== filters.hubCode) return false;
      if (filters.date && booking.appointment?.date !== filters.date) return false;
      return true;
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function updateBookingStatus(idOrReference, { status, note = "", actor = "technician" }) {
  const bookings = await readBookings();
  const index = bookings.findIndex((booking) => booking.id === idOrReference || booking.reference === idOrReference);
  if (index === -1) return undefined;

  const now = new Date().toISOString();
  bookings[index] = {
    ...bookings[index],
    status,
    updatedAt: now,
    statusHistory: [
      ...(bookings[index].statusHistory || []),
      {
        status,
        note,
        at: now,
        actor,
      },
    ],
  };
  await writeBookings(bookings);
  return bookings[index];
}

export async function assignBooking(idOrReference, { technician, actor = "admin", note = "" }) {
  const bookings = await readBookings();
  const index = bookings.findIndex((booking) => booking.id === idOrReference || booking.reference === idOrReference);
  if (index === -1) return undefined;

  const now = new Date().toISOString();
  bookings[index] = {
    ...bookings[index],
    assignedTechnician: technician || null,
    updatedAt: now,
    statusHistory: [
      ...(bookings[index].statusHistory || []),
      {
        status: bookings[index].status,
        note: note || (technician ? `Assigned to ${technician}.` : "Unassigned."),
        at: now,
        actor,
      },
    ],
  };
  await writeBookings(bookings);
  return bookings[index];
}

export async function addBookingMessage(idOrReference, { role, author, body }) {
  const bookings = await readBookings();
  const index = bookings.findIndex((booking) => booking.id === idOrReference || booking.reference === idOrReference);
  if (index === -1) return undefined;

  const now = new Date().toISOString();
  const message = {
    id: randomUUID(),
    role,
    author,
    body,
    at: now,
  };

  bookings[index] = {
    ...bookings[index],
    updatedAt: now,
    messages: [...(bookings[index].messages || []), message],
  };
  await writeBookings(bookings);
  return bookings[index];
}
