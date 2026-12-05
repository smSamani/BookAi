import { createHash } from "node:crypto";
import { canonicalStaffEmail } from "../repositories/postgres/postgresStaffUserRepository.js";
import { createSessionToken, hashSessionToken } from "../repositories/postgres/postgresStaffSessionRepository.js";
import { isRepositoryError } from "../repositories/repositoryErrors.js";
import { hasAnyStaffPermission, hasStaffPermission, permissionsForRoles } from "./permissions.js";
import { hashPassword, verifyPassword } from "./passwords.js";

export class StaffAuthError extends Error {
  constructor(code, message, { status = 401, category = "authentication", retryable = false } = {}) {
    super(message);
    this.name = "StaffAuthError";
    this.code = code;
    this.status = status;
    this.category = category;
    this.retryable = retryable;
  }
}

function safePrincipal(user) {
  if (!user) return undefined;
  const roles = [...(user.roles || [])].sort();
  return Object.freeze({
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    roles,
    permissions: permissionsForRoles(roles),
  });
}

function metadataHash(value) {
  if (!value) return null;
  return createHash("sha256").update(String(value), "utf8").digest("hex");
}

function networkPrefix(value) {
  const raw = String(value || "").trim();
  if (!raw) return null;
  if (raw.includes(".")) return raw.split(".").slice(0, 3).join(".");
  return raw.split(":").slice(0, 4).join(":");
}

function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    isActive: user.isActive,
    roles: [...(user.roles || [])].sort(),
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export function createPostgresStaffAuthService({
  userRepository,
  sessionRepository,
  config = {},
  now = () => new Date(),
} = {}) {
  if (!userRepository || !sessionRepository) throw new TypeError("Staff user and session repositories are required.");
  const sessionTtlMs = config.staffSessionTtlMs || 8 * 60 * 60 * 1000;
  const inactivityTtlMs = config.staffInactivityTtlMs || 30 * 60 * 1000;
  const lockoutThreshold = config.staffMaxFailedLogins || 5;
  const lockoutMs = config.staffLockoutMs || 15 * 60 * 1000;

  async function loadPrincipalByUserId(userId) {
    const user = await userRepository.findById(userId);
    if (!user || !user.isActive) return undefined;
    return safePrincipal(user);
  }

  async function login({ email, password, userAgent, ipAddress } = {}) {
    const identity = canonicalStaffEmail(email);
    const candidate = await userRepository.findByLoginIdentity(identity);
    const passwordMatches = await verifyPassword(password, candidate?.passwordHash);
    const current = now();
    if (!candidate || !passwordMatches) {
      if (candidate) {
        const failure = await userRepository.recordLoginFailure(candidate.id, {
          now: current,
          threshold: lockoutThreshold,
          lockoutMs,
        });
        if (failure.locked) {
          throw new StaffAuthError("account_temporarily_locked", "The staff sign-in could not be completed.", { status: 423 });
        }
      }
      throw new StaffAuthError("invalid_credentials", "The email or password is incorrect.");
    }
    if (!candidate.isActive) throw new StaffAuthError("staff_account_disabled", "The email or password is incorrect.");
    const lockedUntil = candidate.lockedUntil ? new Date(candidate.lockedUntil) : null;
    if (lockedUntil && lockedUntil > current) {
      throw new StaffAuthError("account_temporarily_locked", "The staff sign-in could not be completed.", { status: 423 });
    }

    await userRepository.clearLoginFailures(candidate.id);
    const token = createSessionToken();
    const expiresAt = new Date(current.getTime() + sessionTtlMs);
    await sessionRepository.create({
      staffUserId: candidate.id,
      tokenHash: hashSessionToken(token),
      expiresAt: expiresAt.toISOString(),
      userAgentHash: metadataHash(userAgent),
      ipPrefixHash: metadataHash(networkPrefix(ipAddress)),
    });
    return Object.freeze({ token, expiresAt: expiresAt.toISOString(), principal: safePrincipal(candidate) });
  }

  async function authenticateToken(token) {
    if (typeof token !== "string" || token.length < 32 || token.length > 256) return undefined;
    const current = now();
    const session = await sessionRepository.findActiveByTokenHash(hashSessionToken(token), current);
    if (!session) return undefined;
    if (inactivityTtlMs > 0 && current.getTime() - new Date(session.lastSeenAt).getTime() > inactivityTtlMs) {
      await sessionRepository.revokeByTokenHash(hashSessionToken(token), "inactivity_timeout");
      return undefined;
    }
    const principal = await loadPrincipalByUserId(session.staffUserId);
    if (!principal) {
      await sessionRepository.revokeByTokenHash(hashSessionToken(token), "account_disabled");
      return undefined;
    }
    await sessionRepository.touch(session.id, current);
    return Object.freeze({ principal, session });
  }

  return Object.freeze({
    async login(input) { return login(input); },
    async authenticateToken(token) { return authenticateToken(token); },
    async logout(token) {
      if (typeof token === "string" && token) await sessionRepository.revokeByTokenHash(hashSessionToken(token), "logout");
    },
    async logoutAll(staffUserId, options) { return sessionRepository.revokeAllForUser(staffUserId, options); },
    async currentUser(staffUserId) {
      const user = await userRepository.findById(staffUserId);
      return user?.isActive ? publicUser(user) : undefined;
    },
    async listRoles() { return userRepository.listRoles(); },
    async listUsers(options) { return (await userRepository.list(options)).map(publicUser); },
    async getUser(id) {
      const user = await userRepository.findById(id);
      return user ? publicUser(user) : undefined;
    },
    async createUser({ email, displayName, password, roleIds }) {
      const passwordHash = await hashPassword(password);
      try {
        const user = await userRepository.create({ email, displayName, passwordHash, roleIds });
        return publicUser(user);
      } catch (error) {
        if (isRepositoryError(error) && error.code === "repository_conflict") {
          throw new StaffAuthError("staff_email_conflict", "A staff user with this email already exists.", { status: 409, category: "conflict" });
        }
        throw error;
      }
    },
    async updateUser(id, input) {
      try {
        const user = await userRepository.updateProfile(id, input);
        return user ? publicUser(user) : undefined;
      } catch (error) {
        if (isRepositoryError(error) && error.code === "repository_conflict") {
          throw new StaffAuthError("staff_email_conflict", "A staff user with this email already exists.", { status: 409, category: "conflict" });
        }
        throw error;
      }
    },
    async setUserActive(id, active) {
      const user = await userRepository.setActive(id, active);
      return user ? publicUser(user) : undefined;
    },
    async assignRole(id, roleId) {
      const user = await userRepository.assignRole(id, roleId);
      return user ? publicUser(user) : undefined;
    },
    async removeRole(id, roleId) {
      const user = await userRepository.removeRole(id, roleId);
      return user ? publicUser(user) : undefined;
    },
    async revokeUserSessions(id) { return sessionRepository.revokeAllForUser(id); },
    async cleanupExpiredSessions() { return sessionRepository.cleanup({ now: now() }); },
    hasPermission(principal, permission) { return hasStaffPermission(principal, permission); },
    hasAnyPermission(principal, permissions) { return hasAnyStaffPermission(principal, permissions); },
  });
}

export function createUnavailableStaffAuthService() {
  const unavailable = () => {
    throw new StaffAuthError(
      "staff_authentication_unavailable",
      "Staff authentication requires PostgreSQL runtime mode.",
      { status: 503, category: "dependency", retryable: true },
    );
  };
  return Object.freeze({
    login: unavailable,
    authenticateToken: unavailable,
    logout: async () => undefined,
    logoutAll: unavailable,
    currentUser: unavailable,
    listRoles: unavailable,
    listUsers: unavailable,
    getUser: unavailable,
    createUser: unavailable,
    updateUser: unavailable,
    setUserActive: unavailable,
    assignRole: unavailable,
    removeRole: unavailable,
    revokeUserSessions: unavailable,
    cleanupExpiredSessions: unavailable,
    hasPermission: () => false,
    hasAnyPermission: () => false,
  });
}
