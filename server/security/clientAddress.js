import { isIP } from "node:net";
import { normalizeHost } from "../config/httpSecurity.js";

export class ForwardedHeaderError extends Error {
  constructor(message) {
    super(message);
    this.name = "ForwardedHeaderError";
    this.code = "forwarded_header_invalid";
  }
}

function stripOptionalPort(value) {
  const raw = String(value || "").trim();
  if (raw.startsWith("[") && raw.includes("]")) return raw.slice(1, raw.indexOf("]"));
  if (isIP(raw) || raw.includes(":")) return raw;
  const lastColon = raw.lastIndexOf(":");
  if (lastColon > 0 && /^\d+$/.test(raw.slice(lastColon + 1))) return raw.slice(0, lastColon);
  return raw;
}

export function normalizeClientAddress(value) {
  const raw = stripOptionalPort(value);
  if (!raw || raw.length > 128 || /[\s,;\r\n]/.test(raw)) throw new ForwardedHeaderError("A client address is malformed.");
  if (isIP(raw) === 4) return raw;
  if (isIP(raw) === 6) {
    const mapped = raw.toLowerCase().match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    return mapped ? mapped[1] : raw.toLowerCase();
  }
  throw new ForwardedHeaderError("A client address is not a valid IP address.");
}

function headerValues(req, name) {
  const value = req.headers?.[name];
  if (value === undefined) return [];
  const values = Array.isArray(value) ? value : [value];
  return values.flatMap((item) => String(item).split(",").map((entry) => entry.trim()).filter(Boolean));
}

function parseXForwardedFor(req, hops) {
  const values = headerValues(req, "x-forwarded-for");
  if (values.length === 0) throw new ForwardedHeaderError("Trusted proxy mode requires X-Forwarded-For.");
  if (values.length !== hops) throw new ForwardedHeaderError("The forwarding chain does not match the configured proxy hop count.");
  return values.map((value) => normalizeClientAddress(value));
}

function parseForwardedFor(req, hops) {
  const values = headerValues(req, "forwarded");
  if (values.length === 0) return undefined;
  if (values.length !== hops) throw new ForwardedHeaderError("The Forwarded chain does not match the configured proxy hop count.");
  return values.map((entry) => {
    const match = entry.match(/(?:^|;)\s*for=(?:"([^"\\]*)"|([^;]+))(?:;|$)/i);
    if (!match) throw new ForwardedHeaderError("Forwarded is missing a valid for value.");
    const value = match[1] || match[2];
    return normalizeClientAddress(value);
  });
}

function parseForwardedProtocol(req, hops) {
  const values = headerValues(req, "forwarded");
  if (values.length === 0) return undefined;
  if (values.length !== hops) throw new ForwardedHeaderError("The Forwarded chain does not match the configured proxy hop count.");
  return values.map((entry) => {
    const match = entry.match(/(?:^|;)\s*proto=(https|http)(?:;|$)/i);
    if (!match) throw new ForwardedHeaderError("Forwarded is missing a valid proto value.");
    return match[1].toLowerCase();
  });
}

function parseForwardedProto(req, hops) {
  const values = headerValues(req, "x-forwarded-proto");
  if (values.length === 0) return undefined;
  if (values.length !== hops) throw new ForwardedHeaderError("The forwarded protocol chain does not match the configured proxy hop count.");
  if (!values.every((value) => ["http", "https"].includes(value.toLowerCase()))) {
    throw new ForwardedHeaderError("X-Forwarded-Proto must contain only HTTP or HTTPS values.");
  }
  return values.map((value) => value.toLowerCase());
}

export function getClientAddress(req, securityConfig = {}) {
  const direct = normalizeClientAddress(req.socket?.remoteAddress || "127.0.0.1");
  const hops = Number(securityConfig.trustedProxyHops || 0);
  if (!Number.isInteger(hops) || hops < 0 || hops > 5) throw new ForwardedHeaderError("Trusted proxy hop count is invalid.");
  if (hops === 0) return direct;
  const xff = parseXForwardedFor(req, hops);
  const forwarded = parseForwardedFor(req, hops);
  if (forwarded && forwarded[0] !== xff[0]) throw new ForwardedHeaderError("Forwarded headers disagree about the client address.");
  return xff[0];
}

export function getRequestProtocol(req, securityConfig = {}) {
  const directProtocol = req.socket?.encrypted ? "https" : "http";
  const hops = Number(securityConfig.trustedProxyHops || 0);
  if (hops === 0) return directProtocol;
  const xfp = parseForwardedProto(req, hops);
  const forwarded = parseForwardedProtocol(req, hops);
  if (forwarded && xfp && forwarded[0] !== xfp[0]) throw new ForwardedHeaderError("Forwarded headers disagree about the request protocol.");
  return (xfp?.[0] || forwarded?.[0] || "http");
}

export function validateRequestHost(req, securityConfig = {}) {
  const host = normalizeHost(req.headers?.host || "", "Host");
  if (securityConfig.allowedHostSet?.size && !securityConfig.allowedHostSet.has(host)) {
    throw new ForwardedHeaderError("The request host is not allowed.");
  }
  return host;
}

export function isSecureRequest(req, securityConfig = {}) {
  return getRequestProtocol(req, securityConfig) === "https";
}
