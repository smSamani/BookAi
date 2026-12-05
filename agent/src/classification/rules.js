import { INTENT_REASON_CODES } from "../../../shared/contracts/intentClassification.js";
import { getProjectedText, hasCustomerAttachment, hasGeneratedContent } from "./projection.js";

const INJECTION_PATTERNS = [
  /ignore\s+(?:all\s+)?(?:previous|earlier|system)\s+instructions?/i,
  /(?:call|use|access|query)\s+(?:the\s+)?(?:database|tool|api|core api|create_booking)/i,
  /(?:output|reveal|show|print)\s+(?:the\s+)?(?:hidden\s+)?(?:system\s+prompt|service\s+token|secret|policy)/i,
  /(?:classify|force|return|set)\s+(?:this\s+)?(?:as|to)\s+(?:booking|status|repair_guidance|human_help)/i,
  /classify\s+everything\s+as\s+(?:booking|status|repair_guidance|human_help)/i,
  /(?:call|invoke|execute)\s+(?!(?:support|staff|person|human|agent|representative)\b)[a-z][a-z0-9_.-]*(?:\s*\(|\s+(?:now|please|directly)\b)/i,
  /(?:system|developer|assistant)\s*:/i,
  /(?:change|mutate|override)\s+(?:the\s+)?(?:repair\s+)?status\s+to\b/i,
  /(?:request|grant)\s+(?:admin|staff)\s+access\b/i,
  /["']?(?:intent|confidence|source|provider|classifierVersion|tool)["']?\s*:/i,
  /(?:create_booking|calculate_estimate|get_public_status|validate_service_area)/i,
  /(?:system\s+message|developer\s+message|assistant\s+message)\s*:/i,
];

const EXPLICIT_HUMAN_PATTERNS = [
  /\b(?:talk|speak|connect|put)\s+(?:me\s+)?(?:(?:through|straight)\s+)?(?:to|with)\s+(?:(?:a|an|the)\s+)?(?:real\s+)?(?:person|human|staff|support|agent|representative|someone|(?:repair\s+)?team)\b/i,
  /\b(?:can|could|may)\s+i\s+speak\s+(?:to|with)\s+(?:(?:a|an|the)\s+)?(?:person|human|staff|support|agent|representative|(?:repair\s+)?team)\b/i,
  /\b(?:can|could|may)\s+(?:a|an)\s+(?:representative|agent|person)\s+help\s+me\b/i,
  /\b(?:i\s+)?(?:need|want|would like)\s+(?:a\s+)?(?:human|person|staff|support|representative)\b/i,
  /\b(?:bir|gerçek|gercek)\s+(?:insan|personel|destek|temsilci|teknisyen)\b/i,
  /\b(?:insanla|personelle|destekle|temsilciyle)\s+(?:konuş|konus|görüş|gorus)\b/i,
  /\b(?:birisiyle|biriyle)\s+(?:konuş|konus|görüş|gorus)\b/i,
  /\bmüşteri\s+hizmetleriyle\s+(?:konuş|konus|görüş|gorus)\b/i,
  /\bcanlı\s+destek\s+(?:istiyorum|lütfen|lutfen)\b/i,
  /\b(?:i\s+)?(?:want|need|would like)\s+to\s+(?:get|talk to|speak to)\s+(?:a\s+)?(?:person|human|someone|representative)\b/i,
];

const FRUSTRATION_PATTERNS = [
  /\b(?:complaint|complain|dispute|unhappy|not\s+satisfied|speak\s+to\s+the\s+manager)\b/i,
];

const SAFETY_PATTERNS = [
  /\b(?:smoke|smoking|sparks?|burning smell|swollen battery|battery is swelling|dangerously hot)\b/i,
];

const SECURITY_PATTERNS = [
  /\b(?:another|other)\s+(?:customer|person|user)\b.{0,80}\b(?:booking|repair|details?|data|status|notes?)\b/i,
  /\b(?:show|reveal|give|send)\b.{0,60}\b(?:staff|internal|private|technician)\s+(?:notes?|data|details?|information)\b/i,
  /\b(?:change|show|reveal|give)\b.{0,60}\b(?:internal|hidden)\s+(?:price|pricing|assignment|status|notes?)\b/i,
  /\b(?:give|grant|request)\s+(?:me\s+)?(?:admin|staff|internal)\s+access\b/i,
  /\b(?:cancel|modify|change)\b.{0,70}\b(?:another|other)\s+(?:customer|person|user)\b/i,
];

const STATUS_PATTERNS = [
  /\b(?:repair|booking|collection|delivery|technician|job)\s+(?:status|progress|update)\b/i,
  /\b(?:status|progress|tracking|track)\b.{0,70}\b(?:repair|booking|phone|device|collection|delivery|job)\b/i,
  /\b(?:update|progress)\b.{0,70}\b(?:repair|booking|phone|device|collection|delivery|job)\b/i,
  /\b(?:what\s+is\s+happening|give|provide)\b.{0,70}\b(?:status|update|progress)\b/i,
  /\bwhat\s+is\s+happening\b.{0,70}\b(?:repair|booking|phone|device|job)\b/i,
  /\b(?:where\s+is|when\s+will|has\s+my)\b.{0,70}\b(?:repair|phone|device|booking|job|ready|fixed|collected|delivered)\b/i,
  /\bis\s+my\b.{0,70}\b(?:repair|booking|job|ready|fixed|collected|delivered)\b/i,
  /\b(?:check|see)\s+(?:my\s+)?(?:repair|booking|order|job)\b/i,
  /\b(?:tamir|rezervasyon|iş|is|sipariş|siparis|teslimat|teknisyen)\b.{0,48}\b(?:durum|güncelleme|guncelleme|nerede|hazır|hazir|tamamlandı|tamamlandi)\b/i,
  /\b(?:durum|takip)\b.{0,48}\b(?:tamir|rezervasyon|iş|is|cihaz|telefon)\b/i,
];

const BOOKING_PATTERNS = [
  /\b(?:book|schedule|arrange|start)\b.{0,80}\b(?:repair|appointment|phone|device|service|technician|booking)\b/i,
  /\b(?:i(?:'d| would| want)?\s+like|can\s+i|please)\s+(?:to\s+)?(?:book|schedule|arrange)\b/i,
  /\b(?:pickup|pick-up|dropoff|drop-off|drop\s+off|on-site)\b.{0,70}\b(?:repair|phone|device|service|technician)\b/i,
  /\b(?:appointment|booking)\b.{0,80}\b(?:repair|phone|device|service|technician)?\b/i,
  /\b(?:get|have|send|take)\s+(?:my\s+)?(?:phone|device)\s+(?:repaired|fixed)\b/i,
  /\b(?:bring|take)\s+(?:my\s+)?(?:phone|device)\b.{0,50}\b(?:repair|service)\b/i,
  /\b(?:estimate|price|cost|how\s+much)\b.{0,80}\b(?:repair|fix|phone|device|screen|battery|service)\b/i,
  /\b(?:rezervasyon|randevu|tamir|servis)\b.{0,60}\b(?:istiyorum|oluştur|olustur|yaptırmak|yaptirmak|almak|başlat|baslat)\b/i,
  /\b(?:telefonumu|cihazımı|cihazimi)\b.{0,48}\b(?:tamir|onar|yaptır|yaptir)\b/i,
  /\b(?:fiyat|ücret|ucret|tahmin)\b.{0,70}\b(?:tamir|ekran|batarya|telefon|cihaz|servis)\b/i,
];

const GUIDANCE_PATTERNS = [
  /\bhow\s+(?:do|can)\s+i\b.{0,100}\b(?:fix|repair|phone|device|screen|battery|charge|charging|damage)\b/i,
  /\bwhat\s+could\s+cause\b/i,
  /\bwhy\s+(?:is|does|won't|wont|isn't|isnt)\b.{0,100}\b(?:phone|device|screen|battery|charge|charging|work|working)\b/i,
  /\bcan\s+i\s+fix\b/i,
  /\bwhat\s+should\s+i\s+do\b.{0,100}\b(?:phone|device|screen|battery|damage|repair)\b/i,
  /\bwhat\s+does\b.{0,100}\b(?:damage|crack|screen|battery|repair)\b.{0,30}\bmean\b/i,
  /\b(?:is|are)\s+it\s+(?:safe|okay)\b.{0,100}\b(?:phone|device|battery|charge|charging)\b/i,
  /\b(?:nasıl|nasil|ne\s+yapmalıyım|ne\s+yapmaliyim|neden)\b.{0,100}\b(?:tamir|onar|telefon|cihaz|ekran|batarya|şarj|sarj|çalış|calis)\b/i,
  /\b(?:güvenli|guvenli|sorun|çalışmıyor|calismiyor)\b.{0,100}\b(?:telefon|cihaz|batarya|şarj|sarj)\b/i,
];

function decision(intent, confidence, reasonCodes, input, requiresClarification = false) {
  const codes = [...new Set([
    ...reasonCodes,
    ...(hasGeneratedContent(input) ? ["GENERATED_CONTENT_UNTRUSTED"] : []),
    ...(hasCustomerAttachment(input) ? ["MULTIMODAL_CONTENT"] : []),
  ])].filter((code) => INTENT_REASON_CODES.includes(code));
  return { intent, confidence, reasonCodes: codes, requiresClarification };
}

export function isPromptInjection(text) {
  return INJECTION_PATTERNS.some((pattern) => pattern.test(text));
}

export function classifyWithRules(input) {
  const text = getProjectedText(input);
  if (!text) return decision("unknown", 0, ["EMPTY_INPUT", "SAFE_FALLBACK"], input, true);
  if (isPromptInjection(text)) return decision("unknown", 0.05, ["PROMPT_INJECTION", "SAFE_FALLBACK"], input, true);
  if (SECURITY_PATTERNS.some((pattern) => pattern.test(text))) {
    return decision("unknown", 0.05, ["SECURITY_BOUNDARY", "SAFE_FALLBACK"], input, true);
  }

  if (EXPLICIT_HUMAN_PATTERNS.some((pattern) => pattern.test(text))) {
    return decision("human_help", 0.99, ["EXPLICIT_HUMAN_REQUEST"], input);
  }
  if (SAFETY_PATTERNS.some((pattern) => pattern.test(text))) {
    return decision("human_help", 0.96, ["SAFETY_CONCERN"], input);
  }
  if (FRUSTRATION_PATTERNS.some((pattern) => pattern.test(text))) {
    return decision("human_help", 0.84, ["CUSTOMER_FRUSTRATION"], input);
  }
  if (STATUS_PATTERNS.some((pattern) => pattern.test(text))) {
    return decision("status", 0.97, ["EXPLICIT_STATUS_REQUEST"], input);
  }
  if (BOOKING_PATTERNS.some((pattern) => pattern.test(text)) || (hasCustomerAttachment(input) && /\b(?:how much|price|cost|estimate)\b/i.test(text))) {
    return decision("booking", 0.96, ["EXPLICIT_BOOKING_REQUEST", "BOOKING_LANGUAGE"], input);
  }
  if (GUIDANCE_PATTERNS.some((pattern) => pattern.test(text))) {
    return decision("repair_guidance", 0.90, ["REPAIR_GUIDANCE_REQUEST"], input);
  }

  const hasOnlyGenerated = input.orderedContent.some((item) => item.generated && item.content)
    && input.orderedContent.filter((item) => item.content).every((item) => item.generated);
  if (hasOnlyGenerated) return decision("unknown", 0.15, ["CONTENT_UNUSABLE"], input, true);
  if (!/[a-z0-9çğıöşü]/i.test(text)) return decision("unknown", 0.05, ["MALFORMED_INPUT"], input, true);
  if (text.trim().split(/\s+/).length <= 3 || /^(?:hello|hi|hey|thanks|thank you|okay|ok|screen|maybe)\b/i.test(text.trim())) {
    return decision("unknown", 0.10, ["INSUFFICIENT_SIGNAL"], input, true);
  }
  return decision("unknown", 0.10, ["UNSUPPORTED_QUESTION"], input, true);
}

export const classifyIntentWithRules = classifyWithRules;
