import { MediaProcessingError } from "../errors.js";
import { assertUuid } from "../validation/mediaPolicy.js";

function providerPending(error) {
  return new MediaProcessingError("media_provider_unavailable", "The provider media download boundary is unavailable.", {
    cause: error,
    retryable: error?.retryable === true,
  });
}

export function createInboundMediaSource({ pool, adapter } = {}) {
  if (!pool || typeof pool.query !== "function") throw new TypeError("A PostgreSQL pool is required for the inbound media source.");
  if (!adapter || typeof adapter.openMediaStream !== "function") {
    return Object.freeze({
      async open() { throw new MediaProcessingError("media_provider_unavailable", "The WhatsApp media download boundary is not configured.", { retryable: false }); },
    });
  }
  return Object.freeze({
    async open({ messageId } = {}) {
      const id = assertUuid(messageId, "messageId");
      const result = await pool.query(
        `SELECT id, channel, direction, content_type, external_message_id, metadata_json
           FROM messages WHERE id = $1`,
        [id],
      );
      const message = result.rows[0];
      if (!message || message.channel !== "whatsapp" || message.direction !== "inbound" || !message.external_message_id) {
        throw new MediaProcessingError("media_provider_unavailable", "The inbound provider media reference is unavailable.", { retryable: false });
      }
      try {
        return await adapter.openMediaStream({
          sessionName: message.metadata_json?.sessionName || "default",
          externalMessageId: message.external_message_id,
          contentType: message.content_type,
        });
      } catch (error) {
        throw providerPending(error);
      }
    },
  });
}
