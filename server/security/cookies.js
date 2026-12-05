export const STAFF_SESSION_COOKIE = "ifixnow_staff_session";

function validCookieName(name) {
  return typeof name === "string" && /^[A-Za-z0-9_-]+$/.test(name);
}

export function parseCookies(header = "") {
  const cookies = {};
  for (const segment of String(header).split(";")) {
    const separator = segment.indexOf("=");
    if (separator < 1) continue;
    const name = segment.slice(0, separator).trim();
    if (!validCookieName(name)) continue;
    const value = segment.slice(separator + 1).trim();
    try {
      cookies[name] = decodeURIComponent(value);
    } catch {
      cookies[name] = value;
    }
  }
  return cookies;
}

export function serializeStaffSessionCookie(token, { productionLike = false, maxAgeSeconds = 28_800 } = {}) {
  if (typeof token !== "string") throw new TypeError("A session token is required.");
  const attributes = [
    `${STAFF_SESSION_COOKIE}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
  ];
  if (productionLike) attributes.push("Secure");
  return attributes.join("; ");
}

export function clearStaffSessionCookie({ productionLike = false } = {}) {
  return serializeStaffSessionCookie("", { productionLike, maxAgeSeconds: 0 });
}
