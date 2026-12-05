import { MediaProcessingError } from "../errors.js";

export const MEDIA_CONTENT_TYPES = Object.freeze(["voice", "image", "document", "unknown", "unsupported"]);
export const MEDIA_PROCESSING_STATES = Object.freeze(["pending", "downloading", "validating", "stored", "processing", "completed", "failed", "quarantined", "deleted"]);
export const MEDIA_JOB_STATES = Object.freeze(["pending", "processing", "retry_scheduled", "completed", "failed", "dead_letter", "cancelled"]);

const MIME_EXTENSION_MAP = Object.freeze({
  "audio/ogg": [".ogg", ".oga", ".opus"],
  "audio/opus": [".opus", ".ogg"],
  "audio/mpeg": [".mp3"],
  "audio/wav": [".wav"],
  "image/jpeg": [".jpg", ".jpeg"],
  "image/png": [".png"],
  "image/webp": [".webp"],
  "application/pdf": [".pdf"],
});

export function assertUuid(value, field = "id") {
  if (typeof value !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    throw new MediaProcessingError("media_processing_failed", `${field} must be a UUID.`);
  }
  return value.toLowerCase();
}

export function normalizeMime(value) {
  if (typeof value !== "string" || !/^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/i.test(value.trim())) {
    throw new MediaProcessingError("media_mime_mismatch", "The declared MIME type is invalid.", { quarantine: true });
  }
  return value.trim().toLowerCase();
}

export function extensionForName(value) {
  if (typeof value !== "string" || value.length > 255 || value.includes("\\") || value.includes("/") || value.includes("\0") || [...value].some((character) => character.codePointAt(0) < 32 || character.codePointAt(0) === 127)) return "";
  const index = value.lastIndexOf(".");
  return index >= 0 ? value.slice(index).toLowerCase() : "";
}

export function assertSafeFilename(value) {
  if (value === undefined || value === null || value === "") return true;
  if (typeof value !== "string" || value.length > 255 || value.includes("\\") || value.includes("/") || value.includes("\0") || [...value].some((character) => character.codePointAt(0) < 32 || character.codePointAt(0) === 127)) {
    throw new MediaProcessingError("media_extension_mismatch", "The media filename is not safe metadata.", { quarantine: true });
  }
  return true;
}

export function assertExtensionMatchesMime(filename, mimeType) {
  const extension = extensionForName(filename);
  if (!extension) return true;
  const allowed = MIME_EXTENSION_MAP[mimeType];
  if (allowed && !allowed.includes(extension)) throw new MediaProcessingError("media_extension_mismatch", "The file extension does not match the declared MIME type.", { quarantine: true });
  return true;
}

export function maxBytesForContentType(contentType, config) {
  if (contentType === "voice") return config.maxVoiceBytes;
  if (contentType === "image") return config.maxImageBytes;
  if (contentType === "document") return config.maxDocumentBytes;
  return config.maxDownloadBytes;
}

function readUInt32BE(buffer, offset) {
  return buffer.length >= offset + 4 ? buffer.readUInt32BE(offset) : null;
}

export function detectSignature(buffer) {
  if (!buffer || buffer.length < 4) return { format: "unknown" };
  if (buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return { format: "jpeg", mimeType: "image/jpeg" };
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { format: "png", mimeType: "image/png" };
  if (buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP") return { format: "webp", mimeType: "image/webp" };
  if (buffer.subarray(0, 4).toString("ascii") === "OggS") return { format: "ogg", mimeType: "audio/ogg" };
  if (buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WAVE") return { format: "wav", mimeType: "audio/wav" };
  if (buffer.subarray(0, 3).toString("ascii") === "ID3" || (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0)) return { format: "mp3", mimeType: "audio/mpeg" };
  if (buffer.subarray(0, 5).toString("ascii") === "%PDF-") return { format: "pdf", mimeType: "application/pdf" };
  if (buffer.subarray(0, 2).toString("ascii") === "MZ" || buffer.subarray(0, 4).toString("ascii") === "PK\x03\x04") return { format: "blocked" };
  if (buffer.length >= 12 && buffer.subarray(4, 8).toString("ascii") === "ftyp") return { format: "mp4", mimeType: "video/mp4" };
  return { format: "unknown" };
}

function imageDimensionsFromPng(buffer) {
  if (buffer.length < 24) return null;
  return { width: readUInt32BE(buffer, 16), height: readUInt32BE(buffer, 20) };
}

function imageDimensionsFromWebp(buffer) {
  if (buffer.length < 30) return null;
  const chunk = buffer.subarray(12, 16).toString("ascii");
  if (chunk === "VP8X" && buffer.length >= 30) {
    return {
      width: 1 + buffer[24] + (buffer[25] << 8) + (buffer[26] << 16),
      height: 1 + buffer[27] + (buffer[28] << 8) + (buffer[29] << 16),
    };
  }
  return null;
}

// Read only the bounded JPEG header, never decode untrusted image bytes.
function imageDimensionsFromJpeg(buffer) {
  if(buffer[0]!==0xff||buffer[1]!==0xd8)return null;
  const sof=new Set([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf]);
  let offset=2;
  while(offset<buffer.length){
    if(buffer[offset++]!==0xff)return null;
    while(buffer[offset]===0xff)offset++;
    const marker=buffer[offset++];
    if(marker===0xda||marker===0xd9)return null;
    if(marker===0x01||(marker>=0xd0&&marker<=0xd7))continue;
    if(offset+2>buffer.length)return null;
    const length=buffer.readUInt16BE(offset);
    if(length<2||offset+length>buffer.length)return null;
    if(sof.has(marker)){
      if(length<11)return null;
      const components=buffer[offset+7];
      if(![1,3,4].includes(components)||length!==8+3*components)return null;
      return {height:buffer.readUInt16BE(offset+3),width:buffer.readUInt16BE(offset+5)};
    }
    offset+=length;
  }
  return null;
}

export function imageDimensions(buffer, signature) {
  if (signature.format === "jpeg") return imageDimensionsFromJpeg(buffer);
  if (signature.format === "png") return imageDimensionsFromPng(buffer);
  if (signature.format === "webp") return imageDimensionsFromWebp(buffer);
  return null;
}

export function validateDownloadedMedia({ contentType, declaredMimeType, filename, bytes, signature, durationMs, dimensions, config }) {
  const mimeType = normalizeMime(declaredMimeType);
  if (!config.allowedMimeTypes.includes(mimeType)) throw new MediaProcessingError("media_mime_mismatch", "The MIME type is not permitted by the media policy.", { quarantine: true });
  if (!Number.isSafeInteger(bytes) || bytes < 1 || bytes > maxBytesForContentType(contentType, config)) throw new MediaProcessingError("media_download_too_large", "The media size exceeds the configured limit.", { quarantine: true });
  assertSafeFilename(filename);
  assertExtensionMatchesMime(filename, mimeType);
  const expectedSignature = contentType === "voice"
    ? new Set(["audio/ogg", "audio/wav", "audio/mpeg"])
    : contentType === "image"
      ? new Set(["image/jpeg", "image/png", "image/webp"])
      : contentType === "document"
        ? new Set(["application/pdf"])
        : new Set();
  const signatureMatches = signature?.mimeType && (signature.mimeType === mimeType || (mimeType === "audio/opus" && signature.mimeType === "audio/ogg"));
  if (signature.format === "blocked" || !signatureMatches || !expectedSignature.has(signature.mimeType)) {
    throw new MediaProcessingError("media_signature_invalid", "The media signature does not match the declared MIME type.", { quarantine: true });
  }
  if (contentType === "voice" && durationMs !== undefined && durationMs !== null && (!Number.isSafeInteger(durationMs) || durationMs < 0)) throw new MediaProcessingError("media_processing_failed", "Voice duration metadata is invalid.", { quarantine: true });
  if (contentType === "voice" && Number.isFinite(durationMs) && durationMs > config.maxVoiceDurationMs) throw new MediaProcessingError("media_duration_exceeded", "Voice duration exceeds the configured limit.", { quarantine: true });
  if (contentType === "image" && dimensions) {
    if (!Number.isSafeInteger(dimensions.width) || !Number.isSafeInteger(dimensions.height) || dimensions.width < 1 || dimensions.height < 1) throw new MediaProcessingError("media_dimensions_exceeded", "Image dimensions are invalid.", { quarantine: true });
    if (dimensions.width > config.maxImageWidth || dimensions.height > config.maxImageHeight) throw new MediaProcessingError("media_dimensions_exceeded", "Image dimensions exceed the configured limit.", { quarantine: true });
    if (dimensions.width * dimensions.height > config.maxImagePixels) throw new MediaProcessingError("media_pixel_limit_exceeded", "Image pixel count exceeds the configured limit.", { quarantine: true });
  }
  if (contentType === "image" && ["png", "webp"].includes(signature.format) && !dimensions) {
    throw new MediaProcessingError("media_dimensions_exceeded", "Image dimensions could not be validated safely.", { quarantine: true });
  }
  return { mimeType, sizeBytes: bytes, durationMs: Number.isFinite(durationMs) ? durationMs : null, ...(dimensions || {}) };
}
