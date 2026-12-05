import { randomUUID } from "node:crypto";
import { withTransaction } from "../../db/transaction.js";
import {
  repositoryValidationError,
  withRepositoryErrors,
} from "../repositoryErrors.js";
import { messageRowToLegacyRepairMessage } from "./mappers/messageMapper.js";
import {
  bookingInputToRow,
  bookingRowToDomain,
  isUuid,
  sourceFromActor,
  statusHistoryRowToDomain,
} from "./mappers/bookingMapper.js";

const BOOKING_STATUSES = new Set([
  "submitted",
  "confirmed",
  "assigned",
  "collected",
  "diagnosing",
  "awaiting_parts",
  "repairing",
  "quality_check",
  "ready",
  "out_for_delivery",
  "completed",
  "cancelled",
]);
const BOOKING_REFERENCE_PATTERN = /^ATA-\d{8}-[A-Z0-9]{6}$/;
const MESSAGE_ROLES = new Set(["customer", "technician", "admin"]);
const STATUS_SOURCES = new Set(["system", "customer", "admin", "technician", "import"]);

const BOOKING_COLUMNS = [
  "id",
  "reference",
  "status",
  "customer_id",
  "customer_name",
  "customer_phone",
  "customer_email",
  "device_id",
  "device_brand",
  "device_model",
  "device_category",
  "device_custom",
  "device_summary",
  "issue_ids",
  "issue_summaries",
  "custom_issue_context",
  "service_method",
  "service_area_postcode",
  "service_area_province_code",
  "service_area_hub_code",
  "service_area_available",
  "service_area_snapshot",
  "address_line1",
  "address_line2",
  "address_city",
  "address_region",
  "address_postcode",
  "appointment_date",
  "appointment_slot",
  "intake_description",
  "voice_summary",
  "intake_photo_ids",
  "estimate_min_price",
  "estimate_max_price",
  "estimate_currency",
  "estimate_time_estimate",
  "estimate_minutes",
  "estimate_parts_availability",
  "estimate_issues",
  "estimate_warnings",
  "estimate_assumptions",
  "estimate_version",
  "estimate_valid_until",
  "estimate_manual_assessment_required",
  "assigned_staff_user_id",
  "assigned_technician_snapshot",
  "created_at",
  "updated_at",
].join(", ");

const MESSAGE_COLUMNS = [
  "id",
  "booking_id",
  "conversation_id",
  "channel",
  "direction",
  "message_type",
  "sender_role",
  "sender_identity_ref",
  "recipient_identity_ref",
  "sender_label",
  "body",
  "external_message_id",
  "status",
  "dedupe_key",
  "reply_to_message_id",
  "created_at",
  "updated_at",
].join(", ");

const SELECT_BOOKING_BY_ID = "SELECT " + BOOKING_COLUMNS + " FROM bookings WHERE id = $1";
const SELECT_BOOKING_BY_REFERENCE = "SELECT " + BOOKING_COLUMNS + " FROM bookings WHERE reference = $1";
const INSERT_CUSTOMER = `
  INSERT INTO customers (id, name, phone, email, created_at, updated_at)
  VALUES ($1, $2, $3, $4, $5, $5)
  ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, phone = EXCLUDED.phone,
    email = EXCLUDED.email, updated_at = EXCLUDED.updated_at
  RETURNING id
`;
const INSERT_BOOKING = `
  INSERT INTO bookings (
    id, reference, status, customer_id, customer_name, customer_phone, customer_email,
    device_id, device_brand, device_model, device_category, device_custom, device_summary,
    issue_ids, issue_summaries, custom_issue_context, service_method,
    service_area_postcode, service_area_province_code, service_area_hub_code,
    service_area_available, service_area_snapshot, address_line1, address_line2,
    address_city, address_region, address_postcode, appointment_date, appointment_slot,
    intake_description, voice_summary, intake_photo_ids, estimate_min_price,
    estimate_max_price, estimate_currency, estimate_time_estimate, estimate_minutes,
    estimate_parts_availability, estimate_issues, estimate_warnings, estimate_assumptions,
    estimate_version, estimate_valid_until, estimate_manual_assessment_required,
    assigned_staff_user_id, assigned_technician_snapshot, created_at, updated_at
  ) VALUES (
    $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16,
    $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27, $28, $29, $30, $31,
    $32, $33, $34, $35, $36, $37, $38, $39, $40, $41, $42, $43, $44, $45, $46,
    $47, $48
  )
  RETURNING ${BOOKING_COLUMNS}
`;
const INSERT_STATUS_HISTORY = `
  INSERT INTO booking_status_history (
    id, booking_id, from_status, to_status, changed_at, changed_by_staff_user_id, source, reason
  ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
  RETURNING id, booking_id, from_status, to_status, changed_at, changed_by_staff_user_id, source, reason
`;
const SELECT_STATUS_HISTORY = `
  SELECT id, booking_id, from_status, to_status, changed_at, changed_by_staff_user_id, source, reason
  FROM booking_status_history
  WHERE booking_id = $1
  ORDER BY changed_at ASC, id ASC
`;
const SELECT_MESSAGES_FOR_BOOKING = `
  SELECT ${MESSAGE_COLUMNS}
  FROM messages
  WHERE booking_id = $1 AND channel = 'website'
  ORDER BY created_at ASC, id ASC
`;

function assertExecutor(executor) {
  if (!executor || typeof executor.query !== "function") throw new TypeError("A PostgreSQL query executor is required.");
}

function textOrNull(value) {
  return value === undefined || value === null || value === "" ? null : String(value);
}

function boundedLimit(value) {
  if (value === undefined || value === null || value === "") return 100;
  const limit = Number(value);
  if (!Number.isInteger(limit) || limit < 1 || limit > 500) throw repositoryValidationError("Booking list limit must be between 1 and 500.");
  return limit;
}

function identifierKind(identifier) {
  if (isUuid(identifier)) return "id";
  if (typeof identifier === "string" && BOOKING_REFERENCE_PATTERN.test(identifier)) return "reference";
  return null;
}

function roleToDirection(role) {
  return role === "customer" ? "inbound" : "outbound";
}

function timestamp(value = new Date()) {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) throw repositoryValidationError("A valid timestamp is required.");
  return date.toISOString();
}

export function createPostgresBookingRepository({ executor, pool, client } = {}) {
  const queryExecutor = executor || client || pool;
  assertExecutor(queryExecutor);
  if (!client && (!pool || typeof pool.connect !== "function")) {
    throw new TypeError("A PostgreSQL pool is required for standalone booking writes.");
  }

  const run = (operation, callback) => withRepositoryErrors(operation, callback);
  const atomic = (operation, callback) => run(operation, () => (client ? callback(client) : withTransaction(pool, callback)));

  async function findRowByIdentifier(database, identifier) {
    const kind = identifierKind(identifier);
    if (kind === "id") {
      const result = await database.query(SELECT_BOOKING_BY_ID, [identifier]);
      return result.rows[0];
    }
    if (kind === "reference") {
      const result = await database.query(SELECT_BOOKING_BY_REFERENCE, [identifier]);
      return result.rows[0];
    }
    return undefined;
  }

  async function hydrate(database, row) {
    if (!row) return undefined;
    const history = await database.query(SELECT_STATUS_HISTORY, [row.id]);
    const messages = await database.query(SELECT_MESSAGES_FOR_BOOKING, [row.id]);
    return bookingRowToDomain(row, {
      statusHistory: history.rows.map(statusHistoryRowToDomain),
      messages: messages.rows.map(messageRowToLegacyRepairMessage),
    });
  }

  async function insertHistory(database, historyRow) {
    return database.query(INSERT_STATUS_HISTORY, [
      historyRow.id,
      historyRow.bookingId,
      historyRow.fromStatus,
      historyRow.toStatus,
      historyRow.changedAt,
      historyRow.changedByStaffUserId,
      historyRow.source,
      historyRow.reason,
    ]);
  }

  async function insertBooking(database, row) {
    await database.query(INSERT_CUSTOMER, [
      row.customerId,
      row.customerName,
      row.customerPhone,
      row.customerEmail,
      row.createdAt,
    ]);
    const result = await database.query(INSERT_BOOKING, [
      row.id,
      row.reference,
      row.status,
      row.customerId,
      row.customerName,
      row.customerPhone,
      row.customerEmail,
      row.deviceId,
      row.deviceBrand,
      row.deviceModel,
      row.deviceCategory,
      row.deviceCustom,
      row.deviceSummary,
      row.issueIds,
      row.issueSummaries,
      row.customIssueContext,
      row.serviceMethod,
      row.serviceAreaPostcode,
      row.serviceAreaProvinceCode,
      row.serviceAreaHubCode,
      row.serviceAreaAvailable,
      row.serviceAreaSnapshot,
      row.addressLine1,
      row.addressLine2,
      row.addressCity,
      row.addressRegion,
      row.addressPostcode,
      row.appointmentDate,
      row.appointmentSlot,
      row.intakeDescription,
      row.voiceSummary,
      row.intakePhotoIds,
      row.estimateMinPrice,
      row.estimateMaxPrice,
      row.estimateCurrency,
      row.estimateTimeEstimate,
      row.estimateMinutes,
      row.estimatePartsAvailability,
      row.estimateIssues,
      row.estimateWarnings,
      row.estimateAssumptions,
      row.estimateVersion,
      row.estimateValidUntil,
      row.estimateManualAssessmentRequired,
      row.assignedStaffUserId,
      row.assignedTechnicianSnapshot,
      row.createdAt,
      row.updatedAt,
    ]);
    for (const historyRow of row.historyRows) await insertHistory(database, historyRow);
    return result.rows[0];
  }

  return Object.freeze({
    async createBooking(input) {
      const row = bookingInputToRow(input);
      return atomic("booking creation", async (database) => hydrate(database, await insertBooking(database, row)));
    },

    async findBookingById(id) {
      if (!isUuid(id)) throw repositoryValidationError("booking id must be a UUID.");
      return run("booking lookup", async () => hydrate(queryExecutor, (await queryExecutor.query(SELECT_BOOKING_BY_ID, [id])).rows[0]));
    },

    async findBookingByReference(reference) {
      if (typeof reference !== "string" || !BOOKING_REFERENCE_PATTERN.test(reference)) return undefined;
      return run("booking reference lookup", async () => hydrate(
        queryExecutor,
        (await queryExecutor.query(SELECT_BOOKING_BY_REFERENCE, [reference])).rows[0],
      ));
    },

    async listBookings(filters = {}) {
      const limit = boundedLimit(filters.limit);
      const values = [];
      const conditions = [];
      if (filters.status !== undefined) {
        if (!BOOKING_STATUSES.has(filters.status)) throw repositoryValidationError("Booking status filter is unsupported.");
        values.push(filters.status);
        conditions.push(`status = $${values.length}`);
      }
      if (filters.hubCode) {
        values.push(String(filters.hubCode));
        conditions.push(`service_area_hub_code = $${values.length}`);
      }
      if (filters.date) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(String(filters.date))) throw repositoryValidationError("Booking date filter must be an ISO date.");
        values.push(String(filters.date));
        conditions.push(`appointment_date = $${values.length}`);
      }
      values.push(limit);
      return run("booking listing", async () => {
        const result = await queryExecutor.query(
          `SELECT ${BOOKING_COLUMNS}
           FROM bookings
           ${conditions.length ? `WHERE ${conditions.join(" AND ")}` : ""}
           ORDER BY created_at DESC, id DESC
           LIMIT $${values.length}`,
          values,
        );
        const bookings = [];
        for (const row of result.rows) bookings.push(await hydrate(queryExecutor, row));
        return bookings;
      });
    },

    async updateBookingStatus(identifier, { status, note = "", actor = "technician", source } = {}) {
      if (!BOOKING_STATUSES.has(status)) throw repositoryValidationError("Booking status is unsupported.");
      const kind = identifierKind(identifier);
      if (!kind) return undefined;
      return atomic("booking status update", async (database) => {
        const current = await findRowByIdentifier(database, identifier);
        if (!current) return undefined;
        const changedAt = timestamp();
        const updated = await database.query(
          `UPDATE bookings
           SET status = $2, updated_at = $3
           WHERE id = $1
           RETURNING ${BOOKING_COLUMNS}`,
          [current.id, status, changedAt],
        );
        await insertHistory(database, {
          id: randomUUID(),
          bookingId: current.id,
          fromStatus: current.status,
          toStatus: status,
          changedAt,
          changedByStaffUserId: isUuid(actor) ? actor : null,
          source: source || sourceFromActor(actor),
          reason: textOrNull(note),
        });
        return hydrate(database, updated.rows[0]);
      });
    },

    async appendStatusHistory({ bookingId, fromStatus, toStatus, note = "", actor = "system", source } = {}) {
      if (!BOOKING_STATUSES.has(toStatus)) throw repositoryValidationError("Status history target is unsupported.");
      if (fromStatus !== undefined && fromStatus !== null && !BOOKING_STATUSES.has(fromStatus)) {
        throw repositoryValidationError("Status history source is unsupported.");
      }
      const historySource = source || sourceFromActor(actor);
      if (!STATUS_SOURCES.has(historySource)) throw repositoryValidationError("Status history origin is unsupported.");
      const kind = identifierKind(bookingId);
      if (!kind) return undefined;
      return atomic("status history append", async (database) => {
        const booking = await findRowByIdentifier(database, bookingId);
        if (!booking) return undefined;
        const historyRow = {
          id: randomUUID(),
          bookingId: booking.id,
          fromStatus: fromStatus || booking.status,
          toStatus,
          changedAt: timestamp(),
          changedByStaffUserId: isUuid(actor) ? actor : null,
          source: historySource,
          reason: textOrNull(note),
        };
        await insertHistory(database, historyRow);
        return statusHistoryRowToDomain({
          to_status: historyRow.toStatus,
          reason: historyRow.reason,
          changed_at: historyRow.changedAt,
          source: historyRow.source,
        });
      });
    },

    async getStatusHistory(identifier) {
      const kind = identifierKind(identifier);
      if (!kind) return undefined;
      return run("status history lookup", async () => {
        const booking = await findRowByIdentifier(queryExecutor, identifier);
        if (!booking) return undefined;
        const result = await queryExecutor.query(SELECT_STATUS_HISTORY, [booking.id]);
        return result.rows.map(statusHistoryRowToDomain);
      });
    },

    async assignBooking(identifier, { technician, actor = "admin", note = "", assignedStaffUserId, source } = {}) {
      const kind = identifierKind(identifier);
      if (!kind) return undefined;
      if (technician !== null && technician !== undefined && typeof technician !== "string") {
        throw repositoryValidationError("technician must be a string or null.");
      }
      if (assignedStaffUserId !== undefined && assignedStaffUserId !== null && !isUuid(assignedStaffUserId)) {
        throw repositoryValidationError("assignedStaffUserId must be a UUID.");
      }
      return atomic("booking assignment", async (database) => {
        const current = await findRowByIdentifier(database, identifier);
        if (!current) return undefined;
        const updatedAt = timestamp();
        const result = await database.query(
          `UPDATE bookings
           SET assigned_technician_snapshot = $2,
               assigned_staff_user_id = COALESCE($3, assigned_staff_user_id),
               updated_at = $4
           WHERE id = $1
           RETURNING ${BOOKING_COLUMNS}`,
          [current.id, technician || null, assignedStaffUserId || null, updatedAt],
        );
        await insertHistory(database, {
          id: randomUUID(),
          bookingId: current.id,
          fromStatus: current.status,
          toStatus: current.status,
          changedAt: updatedAt,
          changedByStaffUserId: isUuid(actor) ? actor : null,
          source: source || sourceFromActor(actor),
          reason: textOrNull(note) || (technician ? `Assigned to ${technician}.` : "Unassigned."),
        });
        return hydrate(database, result.rows[0]);
      });
    },

    async addRepairChatMessage(identifier, { role, author, body } = {}) {
      const kind = identifierKind(identifier);
      if (!kind) return undefined;
      if (!MESSAGE_ROLES.has(role)) throw repositoryValidationError("Repair chat role is unsupported.");
      if (typeof body !== "string" || !body.trim() || body.length > 10_000) throw repositoryValidationError("Repair chat body is invalid.");
      return atomic("repair chat message creation", async (database) => {
        const booking = await findRowByIdentifier(database, identifier);
        if (!booking) return undefined;
        const now = timestamp();
        await database.query(
          `INSERT INTO messages (
            id, booking_id, conversation_id, channel, direction, message_type,
            sender_role, sender_type, sender_label, body, status, created_at, updated_at
          ) VALUES ($1, $2, NULL, 'website', $3, 'text', $4, $5, $6, $7, 'received', $8, $8)`,
          [randomUUID(), booking.id, roleToDirection(role), role, role === "customer" ? "customer" : "staff", textOrNull(author) || role, body, now],
        );
        const updated = await database.query(
          `UPDATE bookings SET updated_at = $2 WHERE id = $1 RETURNING ${BOOKING_COLUMNS}`,
          [booking.id, now],
        );
        return hydrate(database, updated.rows[0]);
      });
    },

    async getRepairChatMessages(identifier) {
      const kind = identifierKind(identifier);
      if (!kind) return undefined;
      return run("repair chat lookup", async () => {
        const booking = await findRowByIdentifier(queryExecutor, identifier);
        if (!booking) return undefined;
        const result = await queryExecutor.query(SELECT_MESSAGES_FOR_BOOKING, [booking.id]);
        return result.rows.map(messageRowToLegacyRepairMessage);
      });
    },
  });
}
