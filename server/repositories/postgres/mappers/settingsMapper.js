import { repositoryValidationError } from "../../repositoryErrors.js";

function timestampToIso(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) throw repositoryValidationError("Stored setting timestamp is invalid.");
  return date.toISOString();
}

export function settingRowToDomain(row) {
  if (!row || typeof row !== "object") throw repositoryValidationError("Stored setting row is invalid.");
  return {
    key: row.setting_key,
    value: row.value_json,
    valueType: row.value_type,
    isSecretReference: Boolean(row.is_secret_reference),
    secretReference: row.secret_reference || null,
    updatedAt: timestampToIso(row.updated_at),
    updatedByStaffUserId: row.updated_by_staff_user_id || null,
  };
}
