// Explicit supervised live-transport test only. No provider credentials in the
// application runtime, no webhooks or bot settings changed, no public endpoint.
import { randomBytes, timingSafeEqual } from "node:crypto";
import { open, realpath } from "node:fs/promises";
import { constants } from "node:fs";
import { TelegramBotApiClient } from "../../server/integrations/telegram/telegramClient.js";

const ORIGIN = "https://api.telegram.org";
const USERNAME = "bookaitestbot";
const TOKEN = /^([1-9][0-9]{0,15}):[A-Za-z0-9_-]{20,200}$/u;
const positive = n => Number.isSafeInteger(n) && n > 0;
const object = v => v && typeof v === "object" && !Array.isArray(v);
const invalidText = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u;

export async function readTestBotToken(path) {
  if (path !== "/workspace/.bookai-test/bot-token" || await realpath(path) !== path) throw new Error("Token file must be outside repository.");
  const fd = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const stat = await fd.stat();
    if (!stat.isFile() || (stat.mode & 0o077) !== 0 || stat.uid !== process.getuid() || stat.size > 256) throw new Error("Unsafe bot token file.");
    const token = (await fd.readFile("utf8")).trim();
    if (!TOKEN.test(token)) throw new Error("Invalid bot token file.");
    return token;
  } finally { await fd.close(); }
}

export async function assertDurableIngressAccepted(response) {
  // An exact duplicate can follow a committed ingress whose HTTP response
  // was interrupted. Do not stall the poll offset on that durable result.
  if (response.status !== 202 && response.status !== 200) throw new Error("Test ingress not accepted.");
  const body = await response.json();
  if (!object(body) || body.accepted !== true ||
      (response.status === 200 ? body.duplicate !== true : body.duplicate !== undefined)) throw new Error("Test ingress not accepted.");
}

export function createTelegramTestTransport({ token, fetchImpl = globalThis.fetch, now = Date.now, pairingCode = randomBytes(16).toString("hex") } = {}) {
  const match = typeof token === "string" && TOKEN.exec(token);
  if (!match || !positive(Number(match[1])) || !/^[a-f0-9]{32}$/u.test(pairingCode)) throw new Error("Invalid test transport configuration.");
  const botId = Number(match[1]);
  const fixtureToken = match[1] + ":" + randomBytes(32).toString("hex");
  const client = new TelegramBotApiClient({config:{enabled:true,botToken:token,requestTimeoutMs:25_000},fetchImpl,maxResponseBytes:256*1024});
  const shutdown = new AbortController();
  let pairedChat, verified = false, closed = false, minDate, offset;
  function sameCode(text) {
    const expected = Buffer.from("/start " + pairingCode);
    const supplied = Buffer.from(text);
    return supplied.length === expected.length && timingSafeEqual(supplied, expected);
  }
  async function verify() {
    const me = await client.getMe();
    if (me.id !== String(botId) || me.username?.toLowerCase() !== USERNAME) throw new Error("Token is not the dedicated BookAiTestbot.");
    const webhook = await client.request("getWebhookInfo",{operation:"get_webhook_info",readOnly:true});
    if (!object(webhook) || webhook.url !== "") throw new Error("Test bot has an active or unverifiable webhook; no changes made.");
    minDate = Math.floor(now()/1000);
    verified = true;
  }
  function project(update) {
    const m = update?.message;
    if (!object(m) || !positive(m.message_id) || !positive(m.date) || m.date < minDate ||
        !object(m.chat) || !object(m.from) || m.chat.type !== "private" ||
        m.from.is_bot !== false || !positive(m.from.id) || m.from.id !== m.chat.id || m.chat.id === botId ||
        m.sender_chat || m.forward_origin || m.forward_from || m.forward_from_chat || m.via_bot ||
        typeof m.text !== "string" || !m.text.trim() || m.text.length > 4096 || invalidText.test(m.text)) return null;
    if (pairedChat === undefined) {
      if (!sameCode(m.text)) return null;
      pairedChat = m.chat.id;
    }
    if (m.chat.id !== pairedChat) return null;
    // No user names, handles, attachments, quoted content, or pairing code
    // enter the fixture. Ingress still authorizes the private message and /start.
    return {update_id:update.update_id,message:{message_id:m.message_id,date:m.date,
      from:{id:m.from.id,is_bot:false},chat:{id:m.chat.id,type:"private"},
      text:sameCode(m.text)?"/start":m.text}};
  }
  async function pollOnce(accept) {
    if (!verified || closed || typeof accept !== "function") throw new Error("Test transport not ready.");
    const updates = await client.request("getUpdates",{operation:"get_updates",readOnly:false,
      body:{...(offset===undefined?{}:{offset}),timeout:15,limit:20,allowed_updates:["message"]}});
    if (!Array.isArray(updates) || updates.length > 20) throw new Error("Invalid Telegram update batch.");
    let previous = (offset??0)-1;
    for (const update of updates) {
      if (!object(update) || !positive(update.update_id) || update.update_id <= previous || update.update_id >= Number.MAX_SAFE_INTEGER) throw new Error("Invalid Telegram update ordering.");
      previous = update.update_id;
      if (closed) return;
      const projected = project(update);
      if (projected) await accept(projected);
      offset = update.update_id+1; // advance only after successful durable ingress
    }
  }
  async function send(url, options) {
    if (!verified || closed || pairedChat === undefined) throw new Error("No paired test chat.");
    const parsed = new URL(url);
    if (parsed.origin !== ORIGIN || parsed.pathname !== "/bot"+fixtureToken+"/sendMessage" || parsed.search || parsed.hash ||
        parsed.username || parsed.password || options?.method !== "POST") throw new Error("Unexpected test transport request.");
    const body = JSON.parse(options.body);
    if (!object(body) || Object.keys(body).sort().join(",") !== "chat_id,text" ||
        String(body.chat_id) !== String(pairedChat) || typeof body.text !== "string" || !body.text.trim() || body.text.length > 4096) throw new Error("Out-of-scope test chat or message.");
    // Fixed official origin, no redirects, and the runtime token never leaves
    // this process. The actual credential is only used in this request URL.
    try {
      return await fetchImpl(new URL("/bot"+token+"/sendMessage",ORIGIN),{method:"POST",headers:{"Accept":"application/json","Content-Type":"application/json"},
        body:JSON.stringify({chat_id:pairedChat,text:body.text}),redirect:"error",signal:options.signal?AbortSignal.any([options.signal,shutdown.signal]):shutdown.signal});
    } catch { throw new Error("Telegram test send unavailable."); }
  }
  return Object.freeze({verify,pollOnce,send,fixtureToken,pairingCode,
    paired:()=>pairedChat!==undefined,close(){closed=true;shutdown.abort();client.close();}});
}
