import { z } from "zod";

export const CONVERSATION_REPLY_ACTIONS=Object.freeze(["CONVERSATION_REPLY"]);
export const CONVERSATION_REPLY_LANGUAGES=Object.freeze(["en","tr","fa","fa-Latn"]);
export const CONVERSATION_REPLY_KINDS=Object.freeze(["greeting","thanks","clarify","unavailable"]);

export const SERVICE_MEMORY_TOPICS=Object.freeze(["screen","battery","water","camera","speaker","repair","booking","status","price","phone","tablet","broken","delivery","warranty","refund","iphone","samsung","xiaomi","tomorrow","today"]);
export const conversationReplyDirectiveSchema=z.strictObject({
  action:z.literal("CONVERSATION_REPLY"),conversationId:z.string().uuid(),workflowId:z.string().uuid(),
  version:z.literal(1),kind:z.enum([...CONVERSATION_REPLY_KINDS,"recall"]),language:z.enum(CONVERSATION_REPLY_LANGUAGES),
  topics:z.array(z.enum(SERVICE_MEMORY_TOPICS)).max(4).optional(),
}).superRefine((value,ctx)=>{
  if(value.kind==="recall"?value.topics===undefined:value.topics!==undefined)
    ctx.addIssue({code:"custom",path:["topics"],message:"Memory topics are reserved for the deterministic recall reply."});
});

// Model output chooses only from these reviewed, non-authoritative replies.
// No free generated text, price, service promise, booking action or tool.
const COPY=Object.freeze({
  en:Object.freeze({greeting:"Hi! I’m BookAi, your repair assistant. How can I help you today?",thanks:"You’re welcome! Is there anything else I can help you with?",clarify:"Of course — tell me a little more. Do you need a repair, want to check an existing booking, or have a question?",unavailable:"I’m having a little trouble understanding right now. You can tell me what device needs repair, or ask for human support."}),
  tr:Object.freeze({greeting:"Merhaba! Ben BookAi, onarım asistanınız. Bugün size nasıl yardımcı olabilirim?",thanks:"Rica ederim! Yardımcı olabileceğim başka bir şey var mı?",clarify:"Elbette — biraz daha anlatır mısınız? Onarım yaptırmak, mevcut randevunuzu takip etmek veya bir soru sormak mı istiyorsunuz?",unavailable:"Şu anda sizi anlamakta zorlanıyorum. Cihazınızı ve arızayı yazabilir veya insan desteği isteyebilirsiniz."}),
  fa:Object.freeze({greeting:"سلام! ممنون، خوبم 😊 من دستیار هوشمند BookAi هستم. چطور می‌تونم کمکت کنم؟",thanks:"خواهش می‌کنم! کار دیگه‌ای هست که بتونم کمکت کنم؟",clarify:"حتماً، یکم بیشتر برام توضیح بده. می‌خوای دستگاهت رو تعمیر کنی، وضعیت تعمیر قبلی رو پیگیری کنی یا سؤال دیگه‌ای داری؟",unavailable:"ببخشید، الان در فهم درخواستت کمی مشکل دارم. می‌تونی مشکل دستگاهت رو توضیح بدی یا درخواست پشتیبانی انسانی کنی."}),
  "fa-Latn":Object.freeze({greeting:"Salam! Merci, khoobam 😊 Man dastyaar-e hooshmand-e BookAi hastam. Chetor mitoonam komaket konam?",thanks:"Khahesh mikonam! Kare digei hast ke betoonam komaket konam?",clarify:"Hatman, yekam bishtar tozih bede. Mikhay dastgahet ro tamir koni, vaziyat-e tamiret ro peygiri koni ya soal-e digei dari?",unavailable:"Bebakhshid, alan dar fahm-e darkhastet kami moshkel daram. Mitooni moshkel-e dastgahet ro tozih bedi ya darkhast-e poshtibani ensani koni."}),
});
const labels={
  en:["screen/display","battery/charging","water/liquid","camera","sound","repair","booking","tracking","price","phone","tablet","damage","delivery","warranty","cancellation","iPhone","Samsung","Xiaomi","tomorrow","today"],
  tr:["ekran","batarya/şarj","sıvı","kamera","ses","onarım","randevu","takip","fiyat","telefon","tablet","hasar","teslimat","garanti","iptal","iPhone","Samsung","Xiaomi","yarın","bugün"],
  fa:["صفحه‌نمایش","باتری/شارژ","آب‌خوردگی","دوربین","صدا","تعمیر","رزرو","پیگیری","قیمت","موبایل","تبلت","خرابی","تحویل","گارانتی","لغو","آیفون","سامسونگ","شیائومی","فردا","امروز"],
  "fa-Latn":["safhe","battery/sharj","ab-khordegi","camera","seda","tamir","reserve","peygiri","gheymat","mobile","tablet","kharabi","tahvil","garanti","laghv","iPhone","Samsung","Xiaomi","farda","emrooz"],
};
for(const values of Object.values(labels))if(values.length!==SERVICE_MEMORY_TOPICS.length)throw new Error("Service memory label mismatch.");
const recallCopy={
  en:["In your recent messages, you mentioned: ",". These are past discussion topics, not a current booking or status. What would you like to revisit?","I couldn’t find a relevant topic in your retained conversation. Could you remind me?"],
  tr:["Önceki mesajlarınızda şu konular geçiyor: ",". Bunlar geçmiş konuşma konuları, güncel randevu veya durum bilgisi değil. Hangisine dönmek istersiniz?","Saklanan konuşmanızda ilgili bir konu bulamadım. Hatırlatır mısınız?"],
  fa:["در پیام‌های قبلیت این موضوع‌ها رو گفتی: ",". این‌ها فقط موضوع‌های قبلی‌اند، نه وضعیت یا رزرو فعلی. دوست داری کدوم رو پیگیری کنیم؟","موضوع مرتبطی در تاریخچهٔ در دسترس پیدا نکردم. می‌تونی یادآوری کنی؟"],
  "fa-Latn":["Too payam-haye ghablit in mozooha ro gofti: ",". Inha mozoo-haye ghabli hastan, na vaziyat ya reserve-e alan. Kodoom ro peygiri konim?","Too tarikhche-ye dar dastres mozoo-e mortabet peyda nakardam. Mitooni yadavari koni?"],
};
export function renderConversationReply(directive){
  const {language,kind,topics}=conversationReplyDirectiveSchema.parse(directive);
  if(kind==="recall"){
    const [prefix,suffix,empty]=recallCopy[language];
    return topics.length?prefix+topics.map(t=>labels[language][SERVICE_MEMORY_TOPICS.indexOf(t)]).join(", ")+suffix:empty;
  }
  return COPY[language][kind];
}
