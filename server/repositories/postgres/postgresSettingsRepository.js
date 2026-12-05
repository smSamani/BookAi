import { repositoryValidationError, withRepositoryErrors } from "../repositoryErrors.js";
import { settingRowToDomain } from "./mappers/settingsMapper.js";
import { validateSettingInput, validateSettingKey } from "../settingsValidation.js";

const SETTING_COLUMNS = [
  "setting_key",
  "value_json",
  "value_type",
  "is_secret_reference",
  "secret_reference",
  "updated_at",
  "updated_by_staff_user_id",
].join(", ");
const SELECT_SETTING = "SELECT " + SETTING_COLUMNS + " FROM admin_settings WHERE setting_key = $1";
const SETTING_UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function assertExecutor(executor) {
  if (!executor || typeof executor.query !== "function") throw new TypeError("A PostgreSQL query executor is required.");
}

function staffIdOrNull(value) {
  if (value === undefined || value === null || value === "") return null;
  if (!SETTING_UUID_PATTERN.test(String(value))) throw repositoryValidationError("updatedByStaffUserId must be a UUID.");
  return String(value);
}

function boundedLimit(value) {
  if (value === undefined || value === null || value === "") return 200;
  const limit = Number(value);
  if (!Number.isInteger(limit) || limit < 1 || limit > 500) throw repositoryValidationError("Setting list limit must be between 1 and 500.");
  return limit;
}

export function createPostgresSettingsRepository({ executor } = {}) {
  assertExecutor(executor);
  const run = (operation, callback) => withRepositoryErrors(operation, callback);

  return Object.freeze({
    async getSetting(key) {
      validateSettingKey(key);
      return run("setting lookup", async () => {
        const result = await executor.query(SELECT_SETTING, [key]);
        return result.rows[0] ? settingRowToDomain(result.rows[0]) : undefined;
      });
    },

    async listSettings({ limit } = {}) {
      const bounded = boundedLimit(limit);
      return run("setting listing", async () => {
        const result = await executor.query(
          `SELECT ${SETTING_COLUMNS}
           FROM admin_settings
           ORDER BY setting_key ASC
           LIMIT $1`,
          [bounded],
        );
        return result.rows.map(settingRowToDomain);
      });
    },

    async upsertSetting(input) {
      const normalized = validateSettingInput(input);
      const updatedByStaffUserId = staffIdOrNull(input?.updatedByStaffUserId);
      return run("setting upsert", async () => {
        const result = await executor.query(
          `INSERT INTO admin_settings (
            setting_key, value_json, value_type, is_secret_reference, secret_reference,
            updated_at, updated_by_staff_user_id
          ) VALUES ($1, $2, $3, $4, $5, $6, $7)
          ON CONFLICT (setting_key) DO UPDATE SET
            value_json = EXCLUDED.value_json,
            value_type = EXCLUDED.value_type,
            is_secret_reference = EXCLUDED.is_secret_reference,
            secret_reference = EXCLUDED.secret_reference,
            updated_at = EXCLUDED.updated_at,
            updated_by_staff_user_id = EXCLUDED.updated_by_staff_user_id
          RETURNING ${SETTING_COLUMNS}`,
          [
            normalized.key,
            JSON.stringify(normalized.value),
            normalized.valueType,
            normalized.isSecretReference,
            normalized.secretReference,
            new Date().toISOString(),
            updatedByStaffUserId,
          ],
        );
        return settingRowToDomain(result.rows[0]);
      });
    },

    async deleteSetting(key) {
      validateSettingKey(key);
      return run("setting deletion", async () => {
        const result = await executor.query(
          `DELETE FROM admin_settings
           WHERE setting_key = $1
           RETURNING ${SETTING_COLUMNS}`,
          [key],
        );
        return result.rows[0] ? settingRowToDomain(result.rows[0]) : undefined;
      });
    },
  });
}
