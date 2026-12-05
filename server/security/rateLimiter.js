import { createHash } from "node:crypto";

function currentTime(clock) {
  const value = typeof clock === "function" ? clock() : Date.now();
  return value instanceof Date ? value.getTime() : Number(value);
}

export class InProcessRateLimiter {
  constructor({ clock = () => Date.now(), maxKeys = 10_000 } = {}) {
    if (!Number.isInteger(maxKeys) || maxKeys < 1) throw new TypeError("maxKeys must be a positive integer.");
    this.clock = clock;
    this.maxKeys = maxKeys;
    this.entries = new Map();
  }

  get size() {
    return this.entries.size;
  }

  cleanup(now = currentTime(this.clock)) {
    for (const [key, entry] of this.entries) {
      if (entry.resetAt <= now) this.entries.delete(key);
    }
    return this.entries.size;
  }

  evictOne() {
    let candidate;
    for (const [key, entry] of this.entries) {
      if (!candidate || entry.lastSeenAt < candidate.entry.lastSeenAt || (entry.lastSeenAt === candidate.entry.lastSeenAt && key < candidate.key)) {
        candidate = { key, entry };
      }
    }
    if (candidate) this.entries.delete(candidate.key);
  }

  consume(key, { limit, windowMs } = {}) {
    if (typeof key !== "string" || key.length < 1 || key.length > 256) throw new TypeError("A bounded rate-limit key is required.");
    if (!Number.isInteger(limit) || limit < 1 || !Number.isInteger(windowMs) || windowMs < 1) {
      throw new TypeError("Rate-limit rules must contain positive integer limit and windowMs values.");
    }
    const now = currentTime(this.clock);
    this.cleanup(now);
    let entry = this.entries.get(key);
    if (!entry || entry.resetAt <= now) {
      if (!entry && this.entries.size >= this.maxKeys) this.evictOne();
      entry = { count: 0, resetAt: now + windowMs, lastSeenAt: now };
      this.entries.set(key, entry);
    }
    entry.lastSeenAt = now;
    const allowed = entry.count < limit;
    if (allowed) entry.count += 1;
    const retryAfterSeconds = Math.max(1, Math.min(3_600, Math.ceil((entry.resetAt - now) / 1000)));
    return Object.freeze({
      allowed,
      limit,
      remaining: Math.max(0, limit - entry.count),
      retryAfterSeconds,
      resetAt: entry.resetAt,
    });
  }

  reset() {
    this.entries.clear();
  }
}

export function hashRateLimitPart(value) {
  return createHash("sha256").update(String(value || ""), "utf8").digest("hex");
}

export function createRateLimitKey(category, parts = []) {
  const safeCategory = String(category || "unknown").replace(/[^a-z0-9_-]/gi, "_").slice(0, 48) || "unknown";
  const digest = hashRateLimitPart(parts.map((part) => String(part || "").slice(0, 256)).join("\u001f"));
  return `${safeCategory}:${digest}`;
}

export function createRateLimitKeyForEmail(category, clientAddress, email) {
  return createRateLimitKey(category, [clientAddress, String(email || "").trim().toLowerCase()]);
}
