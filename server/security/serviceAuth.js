import { createHash, randomBytes } from "node:crypto";
import {
  serviceCredentialCreateRequestSchema,
  serviceCredentialRevokeRequestSchema,
  serviceIdentityCreateRequestSchema,
  serviceIdentityUpdateRequestSchema,
  serviceScopeAssignmentRequestSchema,
} from "../../shared/contracts/serviceIdentities.js";
import { isRepositoryError } from "../repositories/repositoryErrors.js";

const SERVICE_TOKEN_PREFIX = "ifix_agent_";
const SERVICE_TOKEN_BYTES = 32;
const SERVICE_TOKEN_MIN_LENGTH = SERVICE_TOKEN_PREFIX.length + 43;
const SERVICE_TOKEN_MAX_LENGTH = 256;
const DEFAULT_CREDENTIAL_TTL_MS = 90 * 24 * 60 * 60 * 1000;
const MAX_CREDENTIAL_TTL_MS = 366 * 24 * 60 * 60 * 1000;
const LAST_USED_WRITE_INTERVAL_MS = 5 * 60 * 1000;
const FORBIDDEN_QUERY_KEYS = new Set(["token", "access_token", "api_key", "service_token", "credential"]);
const FORBIDDEN_COOKIE_KEYS = new Set(["service_token", "access_token", "api_key", "ifixnow_service_token"]);

export class ServiceAuthError extends Error {
  constructor(code, message, { status = 401, category = "authentication", retryable = false } = {}) {
    super(message);
    this.name = "ServiceAuthError";
    this.code = code;
    this.status = status;
    this.category = category;
    this.retryable = retryable;
  }
}

export function createServiceToken() {
  return `${SERVICE_TOKEN_PREFIX}${randomBytes(SERVICE_TOKEN_BYTES).toString("base64url")}`;
}

export function hashServiceToken(token) {
  if (typeof token !== "string") throw new TypeError("A service token must be a string.");
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function isValidServiceToken(token) {
  return typeof token === "string"
    && token.length >= SERVICE_TOKEN_MIN_LENGTH
    && token.length <= SERVICE_TOKEN_MAX_LENGTH
    && token.startsWith(SERVICE_TOKEN_PREFIX)
    && /^[A-Za-z0-9_-]+$/.test(token.slice(SERVICE_TOKEN_PREFIX.length));
}

function invalidBearer(message = "The service credential is invalid.") {
  return new ServiceAuthError("invalid_service_credentials", message);
}

function headerValues(req, headerName) {
  const values = [];
  const rawHeaders = Array.isArray(req?.rawHeaders) ? req.rawHeaders : [];
  for (let index = 0; index < rawHeaders.length; index += 2) {
    if (String(rawHeaders[index] || "").toLowerCase() === headerName) values.push(rawHeaders[index + 1]);
  }
  if (values.length > 0) return values;
  const value = req?.headers?.[headerName];
  if (Array.isArray(value)) return value;
  return value === undefined ? [] : [value];
}

function rejectCredentialInOtherLocations(req) {
  try {
    const url = new URL(req?.url || "/", "http://localhost");
    for (const key of url.searchParams.keys()) {
      if (FORBIDDEN_QUERY_KEYS.has(key.toLowerCase())) throw invalidBearer();
    }
  } catch (error) {
    if (error instanceof ServiceAuthError) throw error;
    throw invalidBearer();
  }
  const cookies = String(req?.headers?.cookie || "").split(";");
  for (const entry of cookies) {
    const [key] = entry.trim().split("=", 1);
    if (FORBIDDEN_COOKIE_KEYS.has(String(key || "").toLowerCase())) throw invalidBearer();
  }
}

export function extractBearerServiceToken(req) {
  rejectCredentialInOtherLocations(req);
  const values = headerValues(req, "authorization");
  if (values.length === 0) return null;
  if (values.length !== 1) throw invalidBearer();
  const value = String(values[0] || "");
  if (value.includes(",") || !/^Bearer[ \t]+\S+$/i.test(value)) throw invalidBearer();
  const token = value.replace(/^Bearer[ \t]+/i, "");
  if (!isValidServiceToken(token)) throw invalidBearer();
  return token;
}

function safeCredential(credential, now = new Date()) {
  if (!credential) return undefined;
  const expiresAt = credential.expiresAt ? new Date(credential.expiresAt) : null;
  const status = credential.status === "active" && expiresAt && expiresAt <= now ? "expired" : credential.status;
  return Object.freeze({
    id: credential.id,
    serviceIdentityId: credential.serviceIdentityId,
    tokenPrefix: credential.tokenPrefix,
    status,
    createdAt: credential.createdAt,
    expiresAt: credential.expiresAt,
    lastUsedAt: credential.lastUsedAt,
    revokedAt: credential.revokedAt,
    revokedByStaffUserId: credential.revokedByStaffUserId,
    revocationReason: credential.revocationReason,
    expiredAt: credential.expiredAt,
    rotatedFromCredentialId: credential.rotatedFromCredentialId,
    createdByStaffUserId: credential.createdByStaffUserId,
  });
}

function safeIdentity(identity, credentials, now = new Date()) {
  if (!identity) return undefined;
  return Object.freeze({
    id: identity.id,
    name: identity.name,
    description: identity.description,
    isActive: identity.isActive,
    scopes: Object.freeze([...(identity.scopes || [])].sort()),
    createdAt: identity.createdAt,
    updatedAt: identity.updatedAt,
    createdByStaffUserId: identity.createdByStaffUserId,
    updatedByStaffUserId: identity.updatedByStaffUserId,
    disabledAt: identity.disabledAt,
    disabledByStaffUserId: identity.disabledByStaffUserId,
    ...(credentials ? { credentials: credentials.map((credential) => safeCredential(credential, now)) } : {}),
  });
}

function serviceErrorFromRepository(error, entity = "service identity") {
  if (!isRepositoryError(error)) throw error;
  if (error.code === "repository_conflict") {
    throw new ServiceAuthError(`${entity.replaceAll(" ", "_")}_conflict`, `The ${entity} conflicts with an existing record.`, { status: 409, category: "conflict" });
  }
  if (error.code === "repository_validation_error" || error.code === "repository_integrity_error") {
    throw new ServiceAuthError(`${entity.replaceAll(" ", "_")}_invalid`, `The ${entity} request failed validation.`, { status: 400, category: "validation" });
  }
  throw error;
}

function parseRequest(schema, input, message) {
  const result = schema.safeParse(input);
  if (!result.success) throw new ServiceAuthError("service_request_invalid", message, { status: 400, category: "validation" });
  return result.data;
}

function resolveExpiry(value, now) {
  const parsed = value ? new Date(value) : new Date(now.getTime() + DEFAULT_CREDENTIAL_TTL_MS);
  if (Number.isNaN(parsed.getTime()) || parsed <= now) {
    throw new ServiceAuthError("service_credential_expiry_invalid", "The service credential expiry is invalid.", { status: 400, category: "validation" });
  }
  if (parsed.getTime() - now.getTime() > MAX_CREDENTIAL_TTL_MS) {
    throw new ServiceAuthError("service_credential_expiry_too_far", "The service credential expiry is too far in the future.", { status: 400, category: "validation" });
  }
  return parsed.toISOString();
}

function assertActorId(actorId) {
  if (actorId === undefined || actorId === null || actorId === "") return null;
  return actorId;
}

export function createPostgresServiceAuthService({ repository, now = () => new Date() } = {}) {
  if (!repository) throw new TypeError("A service identity repository is required.");

  async function authenticateToken(token) {
    if (!isValidServiceToken(token)) return undefined;
    const current = now();
    const match = await repository.findActiveByTokenHash(hashServiceToken(token), current);
    if (!match || !match.identity?.isActive) return undefined;
    const expiresAt = match.credential.expiresAt ? new Date(match.credential.expiresAt) : null;
    if (expiresAt && expiresAt <= current) return undefined;
    const lastUsedAt = match.credential.lastUsedAt ? new Date(match.credential.lastUsedAt) : null;
    if (!lastUsedAt || current.getTime() - lastUsedAt.getTime() >= LAST_USED_WRITE_INTERVAL_MS) {
      await repository.touchCredential(match.credential.id, current);
    }
    const principal = Object.freeze({
      principalType: "service",
      serviceIdentityId: match.identity.id,
      credentialId: match.credential.id,
      name: match.identity.name,
      scopes: Object.freeze([...match.identity.scopes].sort()),
    });
    return Object.freeze({ principal, identity: safeIdentity(match.identity), credential: safeCredential(match.credential, current) });
  }

  async function listIdentities(options = {}) {
    try {
      const identities = await repository.list(options);
      return Promise.all(identities.map(async (identity) => safeIdentity(identity, await repository.listCredentials(identity.id), now())));
    } catch (error) {
      serviceErrorFromRepository(error);
    }
  }

  async function getIdentity(id) {
    try {
      const identity = await repository.findById(id);
      return identity ? safeIdentity(identity, await repository.listCredentials(identity.id), now()) : undefined;
    } catch (error) {
      serviceErrorFromRepository(error);
    }
  }

  async function createIdentity(input, { actorId } = {}) {
    const payload = parseRequest(serviceIdentityCreateRequestSchema, input, "Service identity payload failed validation.");
    try {
      return safeIdentity(await repository.create({
        name: payload.name,
        description: payload.description,
        scopes: payload.scopeIds,
        createdByStaffUserId: assertActorId(actorId),
      }));
    } catch (error) {
      serviceErrorFromRepository(error);
    }
  }

  async function updateIdentity(id, input, { actorId } = {}) {
    const payload = parseRequest(serviceIdentityUpdateRequestSchema, input, "Service identity update failed validation.");
    try {
      const identity = await repository.update(id, { ...payload, actorId });
      return identity ? safeIdentity(identity) : undefined;
    } catch (error) {
      serviceErrorFromRepository(error);
    }
  }

  async function setIdentityActive(id, isActive, { actorId, reason } = {}) {
    try {
      const identity = await repository.setActive(id, Boolean(isActive), { actorId: assertActorId(actorId), reason });
      return identity ? safeIdentity(identity, await repository.listCredentials(identity.id), now()) : undefined;
    } catch (error) {
      serviceErrorFromRepository(error);
    }
  }

  async function addScope(id, input, { actorId } = {}) {
    const payload = parseRequest(serviceScopeAssignmentRequestSchema, input, "Service scope payload failed validation.");
    try {
      const identity = await repository.addScope(id, payload.scopeId, { actorId: assertActorId(actorId) });
      return identity ? safeIdentity(identity, await repository.listCredentials(identity.id), now()) : undefined;
    } catch (error) {
      serviceErrorFromRepository(error);
    }
  }

  async function removeScope(id, scopeId, { actorId } = {}) {
    try {
      const identity = await repository.removeScope(id, scopeId, { actorId: assertActorId(actorId) });
      return identity ? safeIdentity(identity, await repository.listCredentials(identity.id), now()) : undefined;
    } catch (error) {
      serviceErrorFromRepository(error);
    }
  }

  async function createCredential(input, { actorId } = {}) {
    const { serviceIdentityId, ...request } = input || {};
    const payload = parseRequest(serviceCredentialCreateRequestSchema, request, "Service credential payload failed validation.");
    const current = now();
    const token = createServiceToken();
    try {
      const credential = await repository.createCredential({
        serviceIdentityId,
        tokenHash: hashServiceToken(token),
        tokenPrefix: token.slice(0, 20),
        expiresAt: resolveExpiry(payload.expiresAt, current),
        createdByStaffUserId: assertActorId(actorId),
      });
      if (!credential) throw new ServiceAuthError("service_identity_not_found", "Service identity not found.", { status: 404, category: "not_found" });
      return Object.freeze({ credential: safeCredential(credential, current), token });
    } catch (error) {
      if (error instanceof ServiceAuthError) throw error;
      serviceErrorFromRepository(error, "service credential");
    }
  }

  async function rotateCredential(id, input = {}, { actorId, serviceIdentityId } = {}) {
    const payload = parseRequest(serviceCredentialCreateRequestSchema, input, "Service credential rotation payload failed validation.");
    const current = now();
    const token = createServiceToken();
    try {
      const result = await repository.rotateCredential(id, {
        tokenHash: hashServiceToken(token),
        tokenPrefix: token.slice(0, 20),
        expiresAt: resolveExpiry(payload.expiresAt, current),
        actorId: assertActorId(actorId),
        serviceIdentityId,
      });
      if (!result) throw new ServiceAuthError("service_credential_not_found", "Service credential not found.", { status: 404, category: "not_found" });
      return Object.freeze({ credential: safeCredential(result.credential, current), token, rotatedFrom: safeCredential(result.rotatedFrom, current) });
    } catch (error) {
      if (error instanceof ServiceAuthError) throw error;
      serviceErrorFromRepository(error, "service credential");
    }
  }

  async function revokeCredential(id, input = {}, { actorId, serviceIdentityId } = {}) {
    const payload = parseRequest(serviceCredentialRevokeRequestSchema, input, "Service credential revocation payload failed validation.");
    try {
      const credential = await repository.revokeCredential(id, {
        actorId: assertActorId(actorId),
        reason: payload.reason,
        serviceIdentityId,
      });
      return credential ? safeCredential(credential, now()) : undefined;
    } catch (error) {
      serviceErrorFromRepository(error, "service credential");
    }
  }

  return Object.freeze({
    authenticateToken,
    listIdentities,
    getIdentity,
    createIdentity,
    updateIdentity,
    setIdentityActive,
    addScope,
    removeScope,
    createCredential,
    rotateCredential,
    revokeCredential,
    cleanupExpired: () => repository.cleanupExpired({ now: now() }),
    hasScope(principal, scopeId) { return principal?.principalType === "service" && principal.scopes?.includes(scopeId); },
    hasAnyScope(principal, scopeIds = []) { return scopeIds.some((scopeId) => principal?.principalType === "service" && principal.scopes?.includes(scopeId)); },
  });
}

export function createUnavailableServiceAuthService() {
  const unavailable = () => {
    throw new ServiceAuthError(
      "service_authentication_unavailable",
      "Service authentication requires PostgreSQL runtime mode.",
      { status: 503, category: "dependency", retryable: true },
    );
  };
  return Object.freeze({
    authenticateToken: unavailable,
    listIdentities: unavailable,
    getIdentity: unavailable,
    createIdentity: unavailable,
    updateIdentity: unavailable,
    setIdentityActive: unavailable,
    addScope: unavailable,
    removeScope: unavailable,
    createCredential: unavailable,
    rotateCredential: unavailable,
    revokeCredential: unavailable,
    cleanupExpired: unavailable,
    hasScope: () => false,
    hasAnyScope: () => false,
  });
}

export { SERVICE_TOKEN_MAX_LENGTH, SERVICE_TOKEN_MIN_LENGTH };
