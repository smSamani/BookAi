import { randomBytes, scrypt as nodeScrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(nodeScrypt);
const VERSION = "v1";
const N = 16_384;
const R = 8;
const P = 1;
const KEY_LENGTH = 64;
const SALT_BYTES = 16;
const MAX_PASSWORD_BYTES = 1_024;
const MIN_PASSWORD_LENGTH = 12;
const MAXMEM = 32 * 1024 * 1024;

function passwordBytes(password) {
  if (typeof password !== "string" || password.trim().length === 0) {
    throw new TypeError("Password must be a non-empty string.");
  }
  const bytes = Buffer.from(password, "utf8");
  if (bytes.length > MAX_PASSWORD_BYTES) throw new TypeError("Password is too long.");
  return bytes;
}

async function derive(password, salt, parameters = { N, r: R, p: P }) {
  const bytes = passwordBytes(password);
  return Buffer.from(await scrypt(bytes, salt, KEY_LENGTH, {
    N: parameters.N,
    r: parameters.r,
    p: parameters.p,
    maxmem: MAXMEM,
  }));
}

function encode(buffer) {
  return Buffer.from(buffer).toString("base64url");
}

function decode(value) {
  return Buffer.from(value, "base64url");
}

export function parsePasswordHash(encoded) {
  if (typeof encoded !== "string") return undefined;
  const parts = encoded.split("$");
  if (parts.length !== 5 || parts[0] !== "scrypt" || parts[1] !== VERSION) return undefined;
  const parameters = /^N=(\d+),r=(\d+),p=(\d+)$/.exec(parts[2]);
  if (!parameters) return undefined;
  const parsed = {
    N: Number(parameters[1]),
    r: Number(parameters[2]),
    p: Number(parameters[3]),
    salt: decode(parts[3]),
    hash: decode(parts[4]),
  };
  if (![parsed.N, parsed.r, parsed.p].every(Number.isSafeInteger)) return undefined;
  if (parsed.N !== N || parsed.r !== R || parsed.p !== P) return undefined;
  if (parsed.salt.length !== SALT_BYTES || parsed.hash.length !== KEY_LENGTH) return undefined;
  return parsed;
}

export async function hashPassword(password) {
  const bytes = passwordBytes(password);
  if (Array.from(bytes.toString("utf8")).length < MIN_PASSWORD_LENGTH) {
    throw new TypeError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
  }
  const salt = randomBytes(SALT_BYTES);
  const hash = await derive(password, salt);
  return `scrypt$${VERSION}$N=${N},r=${R},p=${P}$${encode(salt)}$${encode(hash)}`;
}

export async function verifyPassword(password, encoded) {
  let parsed = parsePasswordHash(encoded);
  if (!parsed) {
    // Keep an unknown-user path on the same expensive primitive without using
    // a reusable secret or exposing a credential-like dummy hash.
    parsed = { N, r: R, p: P, salt: Buffer.alloc(SALT_BYTES, 0x5a), hash: Buffer.alloc(KEY_LENGTH, 0) };
  }
  let derived;
  try {
    derived = await derive(password, parsed.salt, parsed);
  } catch {
    return false;
  }
  return derived.length === parsed.hash.length && timingSafeEqual(derived, parsed.hash);
}

export const passwordPolicy = Object.freeze({
  algorithm: "scrypt",
  version: VERSION,
  N,
  r: R,
  p: P,
  saltBytes: SALT_BYTES,
  keyBytes: KEY_LENGTH,
  minimumCharacters: MIN_PASSWORD_LENGTH,
  maximumBytes: MAX_PASSWORD_BYTES,
});
