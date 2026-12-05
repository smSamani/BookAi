import { z } from "zod";

export const CONVERSATION_REPLY_ACTIONS=Object.freeze(["CONVERSATION_REPLY"]);
export const CONVERSATION_REPLY_LANGUAGES=Object.freeze(["en","tr","fa","fa-Latn"]);
export const CONVERSATION_REPLY_KINDS=Object.freeze(["greeting","thanks","clarify","unavailable"]);

export const conversationReplyDirectiveSchema=z.strictObject({
  action:z.literal("CONVERSATION_REPLY"),conversationId:z.string().uuid(),workflowId:z.string().uuid(),
  version:z.literal(1),kind:z.enum(CONVERSATION_REPLY_KINDS),language:z.enum(CONVERSATION_REPLY_LANGUAGES),
});

// Model output chooses only from these reviewed, non-authoritative replies.
// No free generated text, price, service promise, booking action or tool.
const COPY=Object.freeze({
  en:Object.freeze({greeting:"Hi! I’m BookAi, your repair assistant. How can I help you today?",thanks:"You’re welcome! Is there anything else I can help you with?",clarify:"Of course — tell me a little more. Do you need a repair, want to check an existing booking, or have a question?",unavailable:"I’m having a little trouble understanding right now. You can tell me what device needs repair, or ask for human support."}),
  tr:Object.freeze({greeting:"Merhaba! Ben BookAi, onarım asistanınız. Bugün size nasıl yardımcı olabilirim?",thanks:"Rica ederim! Yardımcı olabileceğim başka bir şey var mı?",clarify:"Elbette — biraz daha anlatır mısınız? Onarım yaptırmak, mevcut randevunuzu takip etmek veya bir soru sormak mı istiyorsunuz?",unavailable:"Şu anda sizi anlamakta zorlanıyorum. Cihazınızı ve arızayı yazabilir veya insan desteği isteyebilirsiniz."}),
  fa:Object.freeze({greeting:"سلام! ممنون، خوبم 😊 من دستیار هوشمند BookAi هستم. چطور می‌تونم کمکت کنم؟",thanks:"خواهش می‌کنم! کار دیگه‌ای هست که بتونم کمکت کنم؟",clarify:"حتماً، یکم بیشتر برام توضیح بده. می‌خوای دستگاهت رو تعمیر کنی، وضعیت تعمیر قبلی رو پیگیری کنی یا سؤال دیگه‌ای داری؟",unavailable:"ببخشید، الان در فهم درخواستت کمی مشکل دارم. می‌تونی مشکل دستگاهت رو توضیح بدی یا درخواست پشتیبانی انسانی کنی."}),
  "fa-Latn":Object.freeze({greeting:"Salam! Merci, khoobam 😊 Man dastyaar-e hooshmand-e BookAi hastam. Chetor mitoonam komaket konam?",thanks:"Khahesh mikonam! Kare digei hast ke betoonam komaket konam?",clarify:"Hatman, yekam bishtar tozih bede. Mikhay dastgahet ro tamir koni, vaziyat-e tamiret ro peygiri koni ya soal-e digei dari?",unavailable:"Bebakhshid, alan dar fahm-e darkhastet kami moshkel daram. Mitooni moshkel-e dastgahet ro tozih bedi ya darkhast-e poshtibani ensani koni."}),
});
export function renderConversationReply(directive){
  const {language,kind}=conversationReplyDirectiveSchema.parse(directive);
  return COPY[language][kind];
}
