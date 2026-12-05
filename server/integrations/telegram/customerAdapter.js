import { createHash, timingSafeEqual } from "node:crypto";
import { canonicalTelegramId } from "../../config/telegram.js";
import { resolveTelegramCustomerConfig } from "../../config/telegramCustomer.js";
import { validTelegramFileId } from "../../security/telegramMediaHandleProtector.js";
import { TelegramBotApiClient } from "./telegramClient.js";
import { telegramError } from "./errors.js";

const TEXT_CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u;
function fail(code, message, status) { throw telegramError(code, message, { status, retryable: false }); }
function object(value) { return Boolean(value) && typeof value === "object" && !Array.isArray(value); }
function validText(value) { return typeof value === "string" && value.trim().length > 0 && value.length <= 4096 && !TEXT_CONTROL.test(value); }
function safePositive(value) {
  // The provider sends numeric JSON IDs. Reject lossy numeric representations.
  if (!Number.isSafeInteger(value) || value < 1) fail("invalid_input", "Telegram ID is invalid.", 422);
  return String(value);
}
function stableId(prefix, ...parts) {
  return `${prefix}_${createHash("sha256").update(JSON.stringify(parts)).digest("hex")}`;
}
function headerValues(request, name) {
  if (Array.isArray(request?.rawHeaders)) {
    const values = [];
    for (let i = 0; i < request.rawHeaders.length; i += 2) {
      if (String(request.rawHeaders[i]).toLowerCase() === name) values.push(String(request.rawHeaders[i + 1] ?? ""));
    }
    return values;
  }
  const value = request?.headers?.[name];
  return Array.isArray(value) ? value : value === undefined ? [] : [value];
}

function verifySecret(request, expected) {
  const values = headerValues(request, "x-telegram-bot-api-secret-token");
  if (values.length !== 1 || typeof values[0] !== "string" || values[0].length < 1 || values[0].length > 256) {
    fail("webhook_secret_invalid", "Webhook authentication failed.", 401);
  }
  const a = createHash("sha256").update(values[0]).digest();
  const b = createHash("sha256").update(expected).digest();
  if (!timingSafeEqual(a, b)) fail("webhook_secret_invalid", "Webhook authentication failed.", 401);
}

/**
 * Separate customer bot boundary. A fetch implementation must be explicitly
 * supplied; there is no ambient live-provider fallback in BookAi's demo.
 */
export function createTelegramCustomerAdapter({ config = resolveTelegramCustomerConfig(), fetchImpl, mediaConfig } = {}) {
  if (!config.enabled) return Object.freeze({
    enabled: false,
    authenticate() { fail("telegram_disabled", "Telegram customer transport is disabled.", 503); },
    acceptWebhook() { fail("telegram_disabled", "Telegram customer transport is disabled.", 503); },
    async sendText() { fail("telegram_disabled", "Telegram customer transport is disabled.", 503); },
    close() {},
  });
  if (!config.botToken || !config.botId || !config.webhookSecretToken || typeof fetchImpl !== "function") {
    throw new TypeError("An explicitly configured customer bot and fetch transport are required.");
  }
  const client = new TelegramBotApiClient({ config, fetchImpl });
  const botScope = stableId("tgbot", config.botId);

  function parseMedia(message) {
    if(!mediaConfig?.enabled)return null;
    // Only ordinary private voice notes, bounded photos and explicitly declared
    // PDF documents. No sender filenames, provider URLs, or attachment ambiguity.
    if ([message.voice,message.photo,message.document].filter(value=>value!==undefined).length!==1 ||
        [message.video,message.video_note,message.audio,message.animation,message.sticker,message.live_photo].some(value=>value!==undefined))return null;
    if(object(message.document)){
      const document=message.document;
      const maxBytes=Math.min(mediaConfig.maxDocumentBytes,mediaConfig.maxDownloadBytes,20*1024*1024);
      if(!validTelegramFileId(document.file_id)||document.mime_type!=="application/pdf"||
        (document.file_size!==undefined&&(!Number.isSafeInteger(document.file_size)||document.file_size<1||document.file_size>maxBytes)))return null;
      // Ignore both file_name and file_unique_id, which are unnecessary.
      return {contentType:"document",fileId:document.file_id,mimeType:"application/pdf"};
    }
    if(object(message.voice)){
      const voice=message.voice;
      const mime=voice.mime_type||"audio/ogg";
      if(!validTelegramFileId(voice.file_id)||!["audio/ogg","audio/opus","audio/mpeg","audio/wav"].includes(mime)||
        !Number.isSafeInteger(voice.duration)||voice.duration<1||voice.duration*1000>mediaConfig.maxVoiceDurationMs||
        (voice.file_size!==undefined&&(!Number.isSafeInteger(voice.file_size)||voice.file_size<1||voice.file_size>Math.min(mediaConfig.maxVoiceBytes,mediaConfig.maxDownloadBytes,20*1024*1024))))return null;
      return {contentType:"voice",fileId:voice.file_id,mimeType:mime,durationMs:voice.duration*1000};
    }
    if(Array.isArray(message.photo)&&message.photo.length>0&&message.photo.length<=20){
      const maxBytes=Math.min(mediaConfig.maxImageBytes,mediaConfig.maxDownloadBytes,20*1024*1024);
      const candidates=message.photo.filter(photo=>object(photo)&&validTelegramFileId(photo.file_id)&&
        Number.isSafeInteger(photo.width)&&photo.width>0&&photo.width<=mediaConfig.maxImageWidth&&
        Number.isSafeInteger(photo.height)&&photo.height>0&&photo.height<=mediaConfig.maxImageHeight&&photo.width*photo.height<=mediaConfig.maxImagePixels&&
        (photo.file_size===undefined||Number.isSafeInteger(photo.file_size)&&photo.file_size>0&&photo.file_size<=maxBytes));
      const best=candidates.sort((a,b)=>b.width*b.height-a.width*a.height)[0];
      if(best)return {contentType:"image",fileId:best.file_id,width:best.width,height:best.height};
    }
    return null;
  }

  function acceptWebhook({ payload, request } = {}) {
    verifySecret(request, config.webhookSecretToken);
    if (!object(payload)) fail("invalid_input", "Telegram update is invalid.", 422);
    const updateId = safePositive(payload.update_id);
    const eventId = stableId("tgupdate", config.botId, updateId);
    if (!object(payload.message)) return Object.freeze({ ignored: true, eventId });
    const message = payload.message;
    // Private direct conversation only; never accept group/admin identities,
    // service events, anonymous senders, bots or forwarded messages.
    if (!object(message.from) || !object(message.chat) || message.from.is_bot !== false
      || message.chat.type !== "private" || message.sender_chat || message.forward_origin || message.forward_from || message.forward_from_chat || message.via_bot) return Object.freeze({ ignored: true, eventId });
    const media=validText(message.text)?null:parseMedia(message);
    if(!validText(message.text)&&!media)return Object.freeze({ignored:true,eventId});
    if(media&&message.caption!==undefined&&(media.contentType==="voice"||!validText(message.caption)))return Object.freeze({ignored:true,eventId});
    const userId = safePositive(message.from.id);
    const chatId = safePositive(message.chat.id);
    if (chatId !== userId || userId === config.botId) return Object.freeze({ ignored: true, eventId });
    const messageId = safePositive(message.message_id);
    if (!Number.isSafeInteger(message.date) || message.date < 1 || message.date > 8_640_000_000_000) {
      fail("invalid_input", "Telegram timestamp is invalid.", 422);
    }
    const text = media ? message.caption || "" : message.text;
    const command = media ? "media" : /^\/start(?: [A-Za-z0-9_-]{1,64})?$/.test(text.trim()) ? "start" : text.trim() === "/consent" ? "consent" : text.trim() === "/stop" ? "stop" : "text";
    // Bot + private chat + message ID scope avoids provider chat-local collisions.
    const result = {
      ignored: false, eventId, botScope,
      externalMessageId: stableId("tgmsg", config.botId, chatId, messageId),
      senderExternalId: stableId("tgcustomer", config.botId, userId),
      recipientTarget: chatId,
      messageSequence: Number(messageId),
      occurredAt: new Date(message.date * 1000).toISOString(),
      command, text:command==="start"?"/start":text, ...(media?{media:Object.freeze(media)}:{}),
    };
    if (object(message.reply_to_message) && object(message.reply_to_message.chat)
      && message.reply_to_message.chat.type === "private" && message.reply_to_message.chat.id === message.chat.id) {
      result.replyToExternalMessageId = stableId("tgmsg", config.botId, chatId, safePositive(message.reply_to_message.message_id));
    }
    return Object.freeze(result);
  }

  async function sendText({ recipientTarget, text } = {}) {
    let chatId;
    try {
      chatId = canonicalTelegramId(recipientTarget, "Customer chat ID", { user: true, allowNumber: false });
    } catch { fail("invalid_input", "Telegram recipient is invalid.", 422); }
    if (!validText(text) || chatId === config.botId || BigInt(chatId) > BigInt(Number.MAX_SAFE_INTEGER)) fail("invalid_input", "Telegram message is invalid.", 422);
    try {
      const result = await client.sendMessage({ chatId, text });
      if (result.chatId !== chatId || !/^[1-9][0-9]*$/u.test(result.messageId) || !Number.isSafeInteger(Number(result.messageId)) || !result.accepted) fail("provider_invalid_response", "Telegram send result is invalid.", 502);
      return Object.freeze({ provider: "telegram", externalMessageId: stableId("tgmsg", config.botId, chatId, result.messageId), providerMessageSequence: Number(result.messageId), accepted: true });
    } catch (error) {
      // Discard provider description, raw body, recipient and token. No send retry.
      const code = ["provider_timeout", "provider_unavailable", "provider_rate_limited", "provider_invalid_response", "provider_rejected", "unauthorized", "forbidden"].includes(error?.code)
        ? error.code : "internal_telegram_error";
      throw telegramError(code, "Telegram customer send did not complete.", { retryable: false });
    }
  }

  async function openMediaStream({fileId,contentType,signal,declaredMimeType,durationMs,assertCurrent}={}) {
    if(!mediaConfig?.enabled||!validTelegramFileId(fileId)||!["image","voice","document"].includes(contentType))fail("invalid_input","Media is unavailable.",422);
    try {
      await assertCurrent?.();
      const file=await client.request("getFile",{body:{file_id:fileId},operation:"get_file",readOnly:false});
      if(signal?.aborted)throw new Error("Cancelled");
      const maximum=Math.min(mediaConfig.maxDownloadBytes,contentType==="voice"?mediaConfig.maxVoiceBytes:contentType==="image"?mediaConfig.maxImageBytes:mediaConfig.maxDocumentBytes,20*1024*1024);
      const path=file?.file_path;
      if(!object(file)||file.file_id!==fileId||typeof path!=="string"||path.length>256||
        !path.split("/").every(part=>/^[A-Za-z0-9_.-]+$/.test(part)&&![".",".."].includes(part))||
        (file.file_size!==undefined&&(!Number.isSafeInteger(file.file_size)||file.file_size<1||file.file_size>maximum)))throw new Error("Invalid file metadata");
      const filename=path.split("/").at(-1),extensions={jpg:"image/jpeg",jpeg:"image/jpeg",png:"image/png",webp:"image/webp",ogg:"audio/ogg",oga:"audio/ogg",opus:"audio/opus",mp3:"audio/mpeg",wav:"audio/wav",pdf:"application/pdf"};
      const mime=extensions[filename.split(".").at(-1).toLowerCase()];
      if(!mime||(contentType==="voice"?!mime.startsWith("audio/"):contentType==="image"?!mime.startsWith("image/"):mime!=="application/pdf")||
        (declaredMimeType&&mime!==declaredMimeType&&!(mime==="audio/ogg"&&declaredMimeType==="audio/opus")))throw new Error("Invalid file type");
      await assertCurrent?.();
      const downloadSignal=signal?AbortSignal.any([signal,AbortSignal.timeout(mediaConfig.downloadTimeoutMs)]):AbortSignal.timeout(mediaConfig.downloadTimeoutMs);
      const response=await fetchImpl(new URL(`/file/bot${config.botToken}/${path}`,"https://api.telegram.org"),{method:"GET",redirect:"error",signal:downloadSignal});
      if(!response.ok||!response.body)throw new Error("File unavailable");
      const header=response.headers.get("content-length"),size=header===null?file.file_size:Number(header);
      if(size!==undefined&&(!Number.isSafeInteger(size)||size<1||size>maximum||file.file_size!==undefined&&size!==file.file_size)){await response.body.cancel().catch(()=>undefined);throw new Error("Invalid file size");}
      async function* stream(){
        let bytes=0;
        for await(const chunk of response.body){
          bytes+=chunk.byteLength;
          if(downloadSignal.aborted||bytes>maximum)throw new Error("File unavailable");
          yield Buffer.from(chunk);
        }
        if(bytes<1||(size!==undefined&&bytes!==size))throw new Error("Invalid file length");
      }
      return {stream:stream(),declaredMimeType:mime,declaredSizeBytes:size,filename:contentType==="document"?"document.pdf":filename,durationMs,requiresImageDimensions:contentType==="image"};
    }catch{throw telegramError("provider_invalid_response","Telegram fixture media could not be opened.",{retryable:false});}
  }

  return Object.freeze({ enabled: true, botScope, openMediaStream, authenticate: (request) => verifySecret(request, config.webhookSecretToken), acceptWebhook, sendText, close: () => client.close() });
}
