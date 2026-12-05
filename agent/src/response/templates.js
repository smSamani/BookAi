import {
  CUSTOMER_RESPONSE_DIRECTIVES,
  CUSTOMER_RESPONSE_TEMPLATE_VERSION,
  validateCustomerResponseTemplateDeclaration,
} from "../../../shared/contracts/customerResponse.js";
import { SUPPORTED_CUSTOMER_LOCALES } from "../../../shared/contracts/customerLanguage.js";

const LOCALES = SUPPORTED_CUSTOMER_LOCALES;

function freezeTemplate(value) {
  return Object.freeze({
    ...value,
    allowedVariables: Object.freeze([...value.allowedVariables]),
  });
}

function declaration({ key, workflowType, directive, locale, text, allowedVariables = [], maxChars = 1_200, maxLines = 12, sensitivity = "customer_safe", interactiveCapability = "none" }) {
  return freezeTemplate(validateCustomerResponseTemplateDeclaration({
    key,
    workflowType,
    directive,
    locale,
    version: CUSTOMER_RESPONSE_TEMPLATE_VERSION,
    allowedVariables,
    maxChars,
    maxLines,
    sensitivity,
    interactiveCapability,
    fallback: "safe_failure",
    text,
  }));
}

const EN = Object.freeze({
  conversation: Object.freeze({CONVERSATION_REPLY:["conversation.reply","{{dialogueText}}",["dialogueText"]]}),
  booking: Object.freeze({
    ASK_DEVICE: ["booking.ask-device", "What device do you need help with?"],
    ASK_DEVICE_DISAMBIGUATION: ["booking.ask-device-disambiguation", "Please choose one option:\n{{candidateLabels}}", ["candidateLabels"], "numbered_text"],
    ASK_ISSUE: ["booking.ask-issue", "What repair issue should we help with?{{candidateLabels}}", ["candidateLabels"], "numbered_text"],
    ASK_SERVICE_MODE: ["booking.ask-service-mode", "How would you like to use our service? Choose pickup, technician visit, drop-off, or post."],
    ASK_POSTCODE: ["booking.ask-postcode", "Please provide your postcode so we can check service availability."],
    ASK_CUSTOMER_NAME: ["booking.ask-customer-name", "What name should we use for this booking?"],
    ASK_PHONE: ["booking.ask-phone", "Please provide the phone number for this booking."],
    ASK_EMAIL: ["booking.ask-email", "Please provide an email address, or tell me if you would rather continue without one."],
    ASK_SCHEDULE: ["booking.ask-schedule", "Do you have a preferred service date or time window?"],
    SHOW_ESTIMATE: ["booking.show-estimate", "I am preparing an estimate from the selected device, issue, and service method. It is not a final price."],
    SHOW_BOOKING_REVIEW: ["booking.show-review", "Please review your request:\n{{reviewSummary}}\n\nReply YES only if these details are correct.", ["reviewSummary"], "none", "personal_customer_safe"],
    ASK_CONFIRMATION: ["booking.ask-confirmation", "Please review your request:\n{{reviewSummary}}\n\nReply YES only if you want me to create this booking.", ["reviewSummary"], "none", "personal_customer_safe"],
    BOOKING_CREATED: ["booking.created", "Your booking was created successfully. Reference: {{bookingReference}}.\n{{estimateDisplay}}\nThis is an estimate, not a final price. We will share the next approved step through this conversation.", ["bookingReference", "estimateDisplay"], "none", "personal_customer_safe"],
    BOOKING_ALREADY_CREATED: ["booking.already-created", "This booking already exists. Reference: {{bookingReference}}.\n{{estimateDisplay}}\nThis is an estimate, not a final price.", ["bookingReference", "estimateDisplay"], "none", "personal_customer_safe"],
    BOOKING_CANCELLED: ["booking.cancelled", "The booking request was cancelled. No new booking was created by this response."],
    SERVICE_AREA_UNAVAILABLE: ["booking.service-area-unavailable", "The selected service is not available for the provided area. No booking was created."],
    SAFE_FAILURE: ["booking.safe-failure", "I could not safely continue this booking request. Please check the details and try again."],
  }),
  status: Object.freeze({
    ASK_STATUS_REFERENCE: ["status.ask-reference", "Please enter the exact repair reference from your booking confirmation."],
    ASK_STATUS_VERIFICATION: ["status.ask-verification", "Please provide the requested verification information so I can continue safely."],
    CLARIFY_STATUS_REFERENCE: ["status.clarify-reference", "I could not verify that repair reference. Please enter it exactly as shown on your booking confirmation."],
    STATUS_LOOKUP_IN_PROGRESS: ["status.lookup-in-progress", "I am checking the repair status. Please wait for the verified result."],
    SHOW_PUBLIC_STATUS: ["status.show-public-status", "The current repair status is: {{publicStatusLabel}}.\nLast updated: {{lastUpdatedDisplay}}." , ["publicStatusLabel", "lastUpdatedDisplay"]],
    STATUS_LOOKUP_NOT_VERIFIED: ["status.lookup-not-verified", "I could not verify that repair request. Please check the reference exactly as shown on your booking confirmation."],
    STATUS_LOOKUP_UNAVAILABLE: ["status.lookup-unavailable", "The repair-status service is temporarily unavailable. Please try again later."],
    STATUS_FLOW_CANCELLED: ["status.cancelled", "The repair-status request was cancelled."],
    STATUS_FLOW_EXPIRED: ["status.expired", "This repair-status request has expired. Please start again with the exact reference."],
    SAFE_FAILURE: ["status.safe-failure", "I could not safely check the repair status. Please try again with the exact reference."],
  }),
  repair_guidance: Object.freeze({
    ASK_DEVICE_CATEGORY: ["guidance.ask-device", "What type of device needs help?"],
    ASK_SYMPTOM_CLARIFICATION: ["guidance.ask-symptom", "What symptom or problem are you experiencing? Please describe one issue at a time."],
    ASK_SAFETY_CLARIFICATION: ["guidance.ask-safety", "Before I continue, is there smoke, fire, a burning smell, extreme heat, sparking, shock, or a swollen or exposed battery?"],
    SHOW_APPROVED_GUIDANCE: ["guidance.show-approved", "Here is the approved guidance available for this request:\n{{approvedGuidanceText}}", ["approvedGuidanceText"]],
    SHOW_APPROVED_SAFETY_WARNING: ["guidance.show-safety-warning", "Approved safety information for this request:\n{{approvedSafetyText}}", ["approvedSafetyText"], "none", "safety_sensitive"],
    STOP_USE_AND_ESCALATE: ["guidance.stop-use", "Please stop using the device for now. I cannot confirm its safety remotely. A technician inspection is required." , [], "none", "safety_sensitive"],
    TECHNICIAN_INSPECTION_REQUIRED: ["guidance.technician-inspection", "A technician inspection is required. I cannot provide a reliable repair instruction for this request." , [], "none", "safety_sensitive"],
    GUIDANCE_NOT_AVAILABLE: ["guidance.not-available", "Approved guidance is not available for this request. I will not invent repair instructions."],
    UNSUPPORTED_GUIDANCE_REQUEST: ["guidance.unsupported", "I cannot safely provide that repair guidance. A technician inspection may be required."],
    GUIDANCE_FLOW_CANCELLED: ["guidance.cancelled", "The repair-guidance request was cancelled."],
    GUIDANCE_FLOW_EXPIRED: ["guidance.expired", "This repair-guidance request has expired. Please start again if you still need help."],
    SAFE_FAILURE: ["guidance.safe-failure", "I could not safely prepare repair guidance for this request."],
  }),
  escalation_follow_up: Object.freeze({
    ESCALATION_PENDING_PROCESSING: ["escalation.pending-processing", "Your question is being processed for support follow-up. You do not need to send it again."],
    ESCALATION_PENDING_ADMIN: ["escalation.pending-admin", "We have sent your question to our support team and are waiting for their response. You do not need to send it again."],
    ESCALATION_ANSWER_PROCESSING: ["escalation.answer-processing", "We have received an update from our support team and are preparing it for delivery."],
    ESCALATION_ANSWER_DELIVERY_PENDING: ["escalation.answer-delivery-pending", "Your support team's update is being delivered through this conversation."],
  }),
});

const TR = Object.freeze({
  conversation: Object.freeze({CONVERSATION_REPLY:["conversation.reply","{{dialogueText}}",["dialogueText"]]}),
  booking: Object.freeze({
    ASK_DEVICE: ["booking.ask-device", "Hangi cihaz için yardım istiyorsunuz?"],
    ASK_DEVICE_DISAMBIGUATION: ["booking.ask-device-disambiguation", "Lütfen seçeneklerden birini seçin:\n{{candidateLabels}}", ["candidateLabels"], "numbered_text"],
    ASK_ISSUE: ["booking.ask-issue", "Hangi onarım sorunuyla ilgileniyorsunuz?{{candidateLabels}}", ["candidateLabels"], "numbered_text"],
    ASK_SERVICE_MODE: ["booking.ask-service-mode", "Hizmeti nasıl kullanmak istersiniz? Teslim alma, teknisyen ziyareti, teslim etme veya posta seçeneklerinden birini seçin."],
    ASK_POSTCODE: ["booking.ask-postcode", "Hizmet uygunluğunu kontrol edebilmemiz için posta kodunuzu paylaşın."],
    ASK_CUSTOMER_NAME: ["booking.ask-customer-name", "Bu rezervasyonda hangi ismi kullanalım?"],
    ASK_PHONE: ["booking.ask-phone", "Bu rezervasyon için telefon numaranızı paylaşın."],
    ASK_EMAIL: ["booking.ask-email", "Bir e-posta adresi paylaşın veya e-posta olmadan devam etmek istediğinizi belirtin."],
    ASK_SCHEDULE: ["booking.ask-schedule", "Tercih ettiğiniz bir hizmet tarihi veya zaman aralığı var mı?"],
    SHOW_ESTIMATE: ["booking.show-estimate", "Seçilen cihaz, sorun ve hizmet yöntemine göre bir tahmin hazırlıyorum. Bu nihai fiyat değildir."],
    SHOW_BOOKING_REVIEW: ["booking.show-review", "Talebinizi kontrol edin:\n{{reviewSummary}}\n\nBilgiler doğruysa yalnızca EVET yazın.", ["reviewSummary"], "none", "personal_customer_safe"],
    ASK_CONFIRMATION: ["booking.ask-confirmation", "Talebinizi kontrol edin:\n{{reviewSummary}}\n\nBu rezervasyonu oluşturmamı istiyorsanız yalnızca EVET yazın.", ["reviewSummary"], "none", "personal_customer_safe"],
    BOOKING_CREATED: ["booking.created", "Rezervasyonunuz başarıyla oluşturuldu. Referans: {{bookingReference}}.\n{{estimateDisplay}}\nBu bir tahmindir, nihai fiyat değildir. Onaylanmış sonraki adımı bu konuşma üzerinden paylaşacağız.", ["bookingReference", "estimateDisplay"], "none", "personal_customer_safe"],
    BOOKING_ALREADY_CREATED: ["booking.already-created", "Bu rezervasyon zaten mevcut. Referans: {{bookingReference}}.\n{{estimateDisplay}}\nBu bir tahmindir, nihai fiyat değildir.", ["bookingReference", "estimateDisplay"], "none", "personal_customer_safe"],
    BOOKING_CANCELLED: ["booking.cancelled", "Rezervasyon talebi iptal edildi. Bu yanıtla yeni bir rezervasyon oluşturulmadı."],
    SERVICE_AREA_UNAVAILABLE: ["booking.service-area-unavailable", "Seçilen hizmet, belirtilen bölgede kullanılamıyor. Rezervasyon oluşturulmadı."],
    SAFE_FAILURE: ["booking.safe-failure", "Bu rezervasyon talebine güvenli şekilde devam edemedim. Bilgileri kontrol edip tekrar deneyin."],
  }),
  status: Object.freeze({
    ASK_STATUS_REFERENCE: ["status.ask-reference", "Lütfen rezervasyon onayınızdaki tamir referansını eksiksiz girin."],
    ASK_STATUS_VERIFICATION: ["status.ask-verification", "Güvenli şekilde devam edebilmem için istenen doğrulama bilgisini paylaşın."],
    CLARIFY_STATUS_REFERENCE: ["status.clarify-reference", "Bu tamir referansını doğrulayamadım. Rezervasyon onayınızda göründüğü şekliyle eksiksiz girin."],
    STATUS_LOOKUP_IN_PROGRESS: ["status.lookup-in-progress", "Tamir durumunu kontrol ediyorum. Lütfen doğrulanmış sonucu bekleyin."],
    SHOW_PUBLIC_STATUS: ["status.show-public-status", "Güncel tamir durumu: {{publicStatusLabel}}.\nSon güncelleme: {{lastUpdatedDisplay}}.", ["publicStatusLabel", "lastUpdatedDisplay"]],
    STATUS_LOOKUP_NOT_VERIFIED: ["status.lookup-not-verified", "Bu tamir talebini doğrulayamadım. Referansı rezervasyon onayınızdaki şekliyle kontrol edin."],
    STATUS_LOOKUP_UNAVAILABLE: ["status.lookup-unavailable", "Tamir durumu hizmeti geçici olarak kullanılamıyor. Daha sonra tekrar deneyin."],
    STATUS_FLOW_CANCELLED: ["status.cancelled", "Tamir durumu talebi iptal edildi."],
    STATUS_FLOW_EXPIRED: ["status.expired", "Bu tamir durumu talebinin süresi doldu. Tam referansla yeniden başlayın."],
    SAFE_FAILURE: ["status.safe-failure", "Tamir durumunu güvenli şekilde kontrol edemedim. Tam referansla tekrar deneyin."],
  }),
  repair_guidance: Object.freeze({
    ASK_DEVICE_CATEGORY: ["guidance.ask-device", "Hangi tür cihazın yardıma ihtiyacı var?"],
    ASK_SYMPTOM_CLARIFICATION: ["guidance.ask-symptom", "Hangi belirtiyi veya sorunu yaşıyorsunuz? Lütfen tek seferde bir sorun açıklayın."],
    ASK_SAFETY_CLARIFICATION: ["guidance.ask-safety", "Devam etmeden önce cihazda duman, ateş, yanık kokusu, aşırı ısınma, kıvılcım, elektrik çarpması veya şişmiş ya da açıkta bir pil var mı?"],
    SHOW_APPROVED_GUIDANCE: ["guidance.show-approved", "Bu talep için mevcut onaylı yönlendirme:\n{{approvedGuidanceText}}", ["approvedGuidanceText"]],
    SHOW_APPROVED_SAFETY_WARNING: ["guidance.show-safety-warning", "Bu talep için onaylı güvenlik bilgisi:\n{{approvedSafetyText}}", ["approvedSafetyText"], "none", "safety_sensitive"],
    STOP_USE_AND_ESCALATE: ["guidance.stop-use", "Şimdilik cihazı kullanmayı bırakın. Cihazın güvenli olduğunu uzaktan doğrulayamam. Teknisyen incelemesi gereklidir.", [], "none", "safety_sensitive"],
    TECHNICIAN_INSPECTION_REQUIRED: ["guidance.technician-inspection", "Teknisyen incelemesi gereklidir. Bu talep için güvenilir bir onarım talimatı veremem.", [], "none", "safety_sensitive"],
    GUIDANCE_NOT_AVAILABLE: ["guidance.not-available", "Bu talep için onaylı yönlendirme mevcut değil. Onarım talimatı uydurmayacağım."],
    UNSUPPORTED_GUIDANCE_REQUEST: ["guidance.unsupported", "Bu onarım yönlendirmesini güvenli şekilde veremem. Teknisyen incelemesi gerekebilir."],
    GUIDANCE_FLOW_CANCELLED: ["guidance.cancelled", "Onarım yönlendirmesi talebi iptal edildi."],
    GUIDANCE_FLOW_EXPIRED: ["guidance.expired", "Bu onarım yönlendirmesi talebinin süresi doldu. Yardıma ihtiyacınız varsa yeniden başlayın."],
    SAFE_FAILURE: ["guidance.safe-failure", "Bu talep için onarım yönlendirmesini güvenli şekilde hazırlayamadım."],
  }),
  escalation_follow_up: Object.freeze({
    ESCALATION_PENDING_PROCESSING: ["escalation.pending-processing", "Sorunuz destek takibi için işleniyor. Tekrar göndermenize gerek yok."],
    ESCALATION_PENDING_ADMIN: ["escalation.pending-admin", "Sorunuzu destek ekibimize ilettik ve yanıtlarını bekliyoruz. Tekrar göndermenize gerek yok."],
    ESCALATION_ANSWER_PROCESSING: ["escalation.answer-processing", "Destek ekibimizden bir güncelleme aldık ve bunu size iletmek için hazırlıyoruz."],
    ESCALATION_ANSWER_DELIVERY_PENDING: ["escalation.answer-delivery-pending", "Destek ekibimizin güncellemesi bu konuşma üzerinden iletiliyor."],
  }),
});

function createTemplateRegistry() {
  const registry = {};
  for (const locale of LOCALES) {
    const source = locale === "en" ? EN : TR;
    for (const workflowType of Object.keys(CUSTOMER_RESPONSE_DIRECTIVES)) {
      for (const directive of CUSTOMER_RESPONSE_DIRECTIVES[workflowType]) {
        const entry = source[workflowType][directive];
        if (!entry) throw new Error(`Missing customer response template for ${workflowType}/${directive}/${locale}.`);
        const [key, text, allowedVariables = [], interactiveCapability = "none", sensitivity = "customer_safe"] = entry;
        const template = declaration({
          key,
          workflowType,
          directive,
          locale,
          text,
          allowedVariables,
          interactiveCapability,
          sensitivity,
        });
        const placeholderNames = [...text.matchAll(/{{([a-z][a-zA-Z0-9]*)}}/g)].map((match) => match[1]);
        if (placeholderNames.some((name) => !template.allowedVariables.includes(name))) {
          throw new Error(`Template ${key} contains an undeclared variable.`);
        }
        registry[`${workflowType}:${directive}:${locale}`] = template;
      }
    }
  }
  return Object.freeze(registry);
}

export const CUSTOMER_RESPONSE_TEMPLATE_REGISTRY = createTemplateRegistry();

function templateParitySignature(template) {
  return JSON.stringify({
    workflowType: template.workflowType,
    directive: template.directive,
    version: template.version,
    allowedVariables: [...template.allowedVariables].sort(),
    maxChars: template.maxChars,
    maxLines: template.maxLines,
    sensitivity: template.sensitivity,
    interactiveCapability: template.interactiveCapability,
    fallback: template.fallback,
  });
}

export function validateCustomerResponseTemplateParity(registry = CUSTOMER_RESPONSE_TEMPLATE_REGISTRY) {
  const byLocale = new Map(LOCALES.map((locale) => [locale, new Map()]));
  for (const template of Object.values(registry)) {
    if (!byLocale.has(template.locale)) {
      const error = new Error("Customer response template registry contains an unsupported locale.");
      error.code = "CUSTOMER_RESPONSE_TEMPLATE_PARITY_INVALID";
      throw error;
    }
    byLocale.get(template.locale).set(`${template.workflowType}:${template.directive}`, template);
  }

  const referenceLocale = LOCALES[0];
  const reference = byLocale.get(referenceLocale);
  const missing = Object.fromEntries(LOCALES.map((locale) => [locale, []]));
  const mismatches = [];
  for (const locale of LOCALES) {
    const entries = byLocale.get(locale);
    for (const key of reference.keys()) if (!entries.has(key)) missing[locale].push(key);
    for (const key of entries.keys()) if (!reference.has(key)) missing[referenceLocale].push(key);
  }
  const keys = new Set([...reference.keys(), ...LOCALES.flatMap((locale) => [...byLocale.get(locale).keys()])]);
  for (const key of [...keys].sort()) {
    const signatures = LOCALES.map((locale) => {
      const template = byLocale.get(locale).get(key);
      return template ? templateParitySignature(template) : null;
    });
    if (signatures.some((signature) => signature === null) || new Set(signatures).size !== 1) {
      mismatches.push(key);
    }
  }
  for (const values of Object.values(missing)) values.sort();
  const result = Object.freeze({
    policy: "same-directives-variables-and-security-metadata",
    locales: Object.freeze([...LOCALES]),
    templateKeys: Object.freeze([...keys].sort()),
    templateCountByLocale: Object.freeze(Object.fromEntries(LOCALES.map((locale) => [locale, byLocale.get(locale).size]))),
    missing: Object.freeze(Object.fromEntries(LOCALES.map((locale) => [locale, Object.freeze([...missing[locale]])]))),
    mismatches: Object.freeze([...mismatches]),
    templateVersion: CUSTOMER_RESPONSE_TEMPLATE_VERSION,
  });
  if (result.mismatches.length || Object.values(result.missing).some((items) => items.length)) {
    const error = new Error("Customer response template locales are not structurally equivalent.");
    error.code = "CUSTOMER_RESPONSE_TEMPLATE_PARITY_INVALID";
    error.details = result;
    throw error;
  }
  return result;
}

export const CUSTOMER_RESPONSE_TEMPLATE_PARITY = validateCustomerResponseTemplateParity();

export const assertCustomerResponseTemplateParity = validateCustomerResponseTemplateParity;

export function getCustomerResponseTemplate(workflowType, directive, locale) {
  return CUSTOMER_RESPONSE_TEMPLATE_REGISTRY[`${workflowType}:${directive}:${locale}`];
}

export function listCustomerResponseTemplates() {
  return Object.freeze(Object.values(CUSTOMER_RESPONSE_TEMPLATE_REGISTRY));
}
