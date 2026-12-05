export const repositoryErrorCodes = Object.freeze([
  "repository_not_found",
  "repository_conflict",
  "repository_validation_error",
  "repository_connection_error",
  "repository_integrity_error",
  "repository_unavailable",
]);

const repositoryErrorCodeSet = new Set(repositoryErrorCodes);

export class RepositoryError extends Error {
  constructor(code, message, { cause, details } = {}) {
    super(message, { cause });
    this.name = "RepositoryError";
    this.code = code;
    if (details !== undefined) this.details = details;
  }
}

export function repositoryError(code, message, options = {}) {
  if (!repositoryErrorCodeSet.has(code)) throw new TypeError(`Unknown repository error code: ${code}`);
  return new RepositoryError(code, message, options);
}

export function repositoryNotFound(entity) {
  return repositoryError("repository_not_found", `${entity} was not found.`);
}

export function repositoryConflict(message, options = {}) {
  return repositoryError("repository_conflict", message, options);
}

export function repositoryValidationError(message, options = {}) {
  return repositoryError("repository_validation_error", message, options);
}

export function isRepositoryError(error) {
  return error instanceof RepositoryError;
}

export function mapPostgresError(error, operation = "database operation") {
  if (isRepositoryError(error)) return error;

  const code = String(error?.code || "");
  if (code === "23505") {
    return repositoryError("repository_conflict", `The ${operation} conflicts with existing data.`, { cause: error });
  }
  if (["23502", "23503", "23514", "22P02", "22001", "22003"].includes(code)) {
    return repositoryError("repository_integrity_error", `The ${operation} violated a database constraint.`, { cause: error });
  }
  if (code.startsWith("08")) {
    return repositoryError("repository_connection_error", `The database connection failed during ${operation}.`, { cause: error });
  }
  if (["57P01", "57P02", "57P03", "53300"].includes(code)) {
    return repositoryError("repository_unavailable", `The database is unavailable during ${operation}.`, { cause: error });
  }
  return repositoryError("repository_connection_error", `The ${operation} failed.`, { cause: error });
}

export async function withRepositoryErrors(operation, callback) {
  try {
    return await callback();
  } catch (error) {
    throw mapPostgresError(error, operation);
  }
}
