import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';

export type AppLanguage = 'en' | 'tr';
export type CurrencyCode = 'USD' | 'TRY';

const LANGUAGE_KEY = 'ata_language';
const FALLBACK_USD_TRY = 47.005842;
const RATE_URL = 'https://open.er-api.com/v6/latest/USD';

const STRINGS = {
  en: {
    languageLabel: 'Language',
    english: 'EN',
    turkish: 'TR',
    home: 'Home',
    booking: 'Booking',
    trackRepair: 'Track repair',
    staffDashboard: 'Staff dashboard',
    operations: 'Operations',
    admin: 'Admin',
    technician: 'Technician',
    warranty: '90-day warranty',
    continueServiceDetails: 'Continue to service details',
    submitRequest: 'Submit request',
    retryBooking: 'Try again',
    bookingSubmitting: 'Submitting booking...',
    bookingSubmitUnavailable: 'We could not create your booking right now. No booking was confirmed. Check your connection and try again.',
    bookingSubmitValidation: 'We could not accept these booking details. No booking was confirmed. Review the form and try again.',
    bookingSubmitInvalidResponse: 'We could not confirm the booking response. Please retry; the same request will be checked safely.',
    bookingSubmitUncertain: 'We could not confirm the result of your booking request. Please retry; the same request will not create a duplicate.',
    reviewConfirm: 'Review & confirm',
    confirmBooking: 'Confirm booking',
    deviceIssue: 'Device & issue',
    serviceDetails: 'Service details',
    confirm: 'Confirm',
    checkRepairPrice: 'Check repair price',
    callNow: 'Call now',
    howItWorks: 'How it works',
    chooseDevice: 'Choose your device',
    reviewEstimate: 'Review estimate',
    chooseService: 'Choose your service',
    confirmedBookingStep: 'Confirm booking',
    customer: 'Customer',
    device: 'Device',
    service: 'Service',
    progress: 'Progress',
    repairChat: 'Repair chat',
    reference: 'Reference',
    estimateTotal: 'Estimated total',
    estimatedPrice: 'Estimated Price',
    estimatedRepairTime: 'Estimated Repair Time',
    partsAvailability: 'Parts Availability',
    checkAvailability: 'Check Availability',
    useMyLocation: 'Use my location',
    availabilityTitle: 'Check Service Availability',
    availabilityHelp: 'Enter an Istanbul district, address, Turkey postcode, province code, or use your location.',
    serviceAvailable: 'Service available',
    outsideServiceArea: 'Outside service area. Try store drop-off.',
    searchDevice: 'Search device',
    addModel: 'Add model',
    addNewDevice: 'Add new device',
    hideDeviceForm: 'Hide device form',
    pricing: 'Pricing',
    serviceRanges: 'Service ranges for selected model',
    baseServices: 'Base services',
    savePricing: 'Save pricing',
    durationMinutes: 'Duration (min)',
    minTry: 'Min TRY',
    maxTry: 'Max TRY',
    minUsd: 'Min USD',
    maxUsd: 'Max USD',
    liveRate: 'Live USD/TRY rate',
    rateFallback: 'Using fallback rate',
    deviceInformation: 'Device Information',
    searchDeviceModel: 'Search your device model...',
    queryingDatabase: 'Querying database...',
    matchesFound: 'Matches Found',
    noMatchesFound: 'No matches found',
    deviceType: 'Device Type',
    manufacturer: 'Manufacturer',
    deviceModel: 'Device Model',
    describeIssue: 'Describe the issue',
    describeByVoice: 'Describe by voice',
    describeByVoiceOrText: 'Describe by voice or text',
    voiceOrTextHelp: 'Speak or type the problem. AI writes a clear repair note and picks the matching repair types for you.',
    voiceHelp: 'Speak the problem. AI writes the description and picks the matching repair types for you.',
    aiAnalyzingTitle: 'AI is analyzing your description...',
    aiAnalyzingSubtitle: 'Extracting the issue and matching repair types',
    aiNoteGenerated: 'AI note generated',
    resetNote: 'Reset note',
    submitForAi: 'Submit for AI',
    understanding: 'Understanding...',
    listening: 'Listening...',
    clickToSpeak: 'Click to speak',
    stop: 'Stop',
    record: 'Record',
    noSpeechDetected: 'No speech was detected. Please record again or type the issue below.',
    typeIssuePlaceholder: "or type it here: tell us exactly what's wrong with your device.",
    selectRepairType: 'Select Repair Type',
    selectParameter: 'Select Parameter',
    close: 'Close',
    messages: 'messages',
    noMessagesYet: 'No messages yet',
    customerLine: 'Customer line',
    customerSupport: 'Customer support',
    writeMessage: 'Write a message...',
    writeReply: 'Write a reply...',
    send: 'Send',
  },
  tr: {
    languageLabel: 'Dil',
    english: 'EN',
    turkish: 'TR',
    home: 'Ana sayfa',
    booking: 'Randevu',
    trackRepair: 'Onarımı takip et',
    staffDashboard: 'Ekip paneli',
    operations: 'Operasyon',
    admin: 'Yönetici',
    technician: 'Teknisyen',
    warranty: '90 gün garanti',
    continueServiceDetails: 'Servis detaylarına geç',
    submitRequest: 'Talebi gönder',
    retryBooking: 'Tekrar dene',
    bookingSubmitting: 'Randevu gönderiliyor...',
    bookingSubmitUnavailable: 'Randevu şu anda oluşturulamadı. Herhangi bir randevu onaylanmadı. Bağlantını kontrol edip tekrar dene.',
    bookingSubmitValidation: 'Randevu bilgileri kabul edilemedi. Herhangi bir randevu onaylanmadı. Formu kontrol edip tekrar dene.',
    bookingSubmitInvalidResponse: 'Randevu yanıtı doğrulanamadı. Lütfen tekrar dene; aynı talep güvenli şekilde kontrol edilecek.',
    bookingSubmitUncertain: 'Randevu talebinin sonucu doğrulanamadı. Lütfen tekrar dene; aynı talep ikinci bir randevu oluşturmayacak.',
    reviewConfirm: 'Kontrol et ve onayla',
    confirmBooking: 'Randevuyu onayla',
    deviceIssue: 'Cihaz ve arıza',
    serviceDetails: 'Servis detayları',
    confirm: 'Onay',
    checkRepairPrice: 'Onarım fiyatını kontrol et',
    callNow: 'Hemen ara',
    howItWorks: 'Nasıl çalışır',
    chooseDevice: 'Cihazını seç',
    reviewEstimate: 'Tahmini fiyatı gör',
    chooseService: 'Servis yöntemini seç',
    confirmedBookingStep: 'Randevuyu onayla',
    customer: 'Müşteri',
    device: 'Cihaz',
    service: 'Servis',
    progress: 'Durum',
    repairChat: 'Onarım sohbeti',
    reference: 'Referans',
    estimateTotal: 'Tahmini toplam',
    estimatedPrice: 'Tahmini fiyat',
    estimatedRepairTime: 'Tahmini onarım süresi',
    partsAvailability: 'Parça durumu',
    checkAvailability: 'Uygunluğu kontrol et',
    useMyLocation: 'Konumumu kullan',
    availabilityTitle: 'Servis bölgesi kontrolü',
    availabilityHelp: 'İstanbul mahallesi, Türkiye posta kodu, il kodu gir veya konumunu kullan.',
    serviceAvailable: 'Servis mevcut',
    outsideServiceArea: 'Servis bölgesi dışında. Mağazaya teslim seçeneğini deneyin.',
    searchDevice: 'Cihaz ara',
    addModel: 'Model ekle',
    addNewDevice: 'Yeni cihaz ekle',
    hideDeviceForm: 'Cihaz formunu kapat',
    pricing: 'Fiyatlandırma',
    serviceRanges: 'Seçili model için servis fiyatları',
    baseServices: 'Temel servisler',
    savePricing: 'Fiyatları kaydet',
    durationMinutes: 'Süre (dk)',
    minTry: 'Min TL',
    maxTry: 'Maks TL',
    minUsd: 'Min USD',
    maxUsd: 'Maks USD',
    liveRate: 'Canlı USD/TRY kuru',
    rateFallback: 'Yedek kur kullanılıyor',
    deviceInformation: 'Cihaz bilgileri',
    searchDeviceModel: 'Cihaz modelini ara...',
    queryingDatabase: 'Veritabanı sorgulanıyor...',
    matchesFound: 'Eşleşme bulundu',
    noMatchesFound: 'Eşleşme bulunamadı',
    deviceType: 'Cihaz tipi',
    manufacturer: 'Marka',
    deviceModel: 'Cihaz modeli',
    describeIssue: 'Arızayı anlat',
    describeByVoice: 'Sesle anlat',
    describeByVoiceOrText: 'Sesle veya yazarak anlat',
    voiceOrTextHelp: 'Sorunu söyle veya yaz. AI net bir onarım notu yazar ve uygun onarım tiplerini seçer.',
    voiceHelp: 'Sorunu söyle. AI açıklamayı yazar ve uygun onarım tiplerini seçer.',
    aiAnalyzingTitle: 'AI açıklamanı inceliyor...',
    aiAnalyzingSubtitle: 'Arıza türü belirleniyor ve eşleşen onarımlar seçiliyor',
    aiNoteGenerated: 'AI notu oluşturuldu',
    resetNote: 'Notu sıfırla',
    submitForAi: "AI'ya gönder",
    understanding: 'Anlaşılıyor...',
    listening: 'Dinleniyor...',
    clickToSpeak: 'Konuşmak için dokun',
    stop: 'Durdur',
    record: 'Kaydet',
    noSpeechDetected: 'Konuşma algılanmadı. Lütfen tekrar kaydet veya arızayı aşağıya yaz.',
    typeIssuePlaceholder: 'veya buraya yaz: cihazında tam olarak ne sorun var?',
    selectRepairType: 'Onarım tipini seç',
    selectParameter: 'Parametre seç',
    close: 'Kapat',
    messages: 'mesaj',
    noMessagesYet: 'Henüz mesaj yok',
    customerLine: 'Müşteri hattı',
    customerSupport: 'Müşteri desteği',
    writeMessage: 'Mesaj yaz...',
    writeReply: 'Yanıt yaz...',
    send: 'Gönder',
  },
} as const;

type TranslationKey = keyof typeof STRINGS.en;

interface LocaleContextValue {
  language: AppLanguage;
  currency: CurrencyCode;
  usdTryRate: number;
  rateUpdatedAt: string | null;
  rateError: string | null;
  setLanguage: (language: AppLanguage) => void;
  refreshRate: () => Promise<void>;
  t: (key: TranslationKey) => string;
  fromTry: (amountTry: number) => number;
  toTry: (amountUsd: number) => number;
  formatAmount: (amount: number, currency?: CurrencyCode) => string;
  formatFromTry: (amountTry: number) => string;
}

const LocaleContext = createContext<LocaleContextValue | undefined>(undefined);

const getInitialLanguage = (): AppLanguage => {
  if (typeof localStorage === 'undefined') return 'en';
  const stored = localStorage.getItem(LANGUAGE_KEY);
  return stored === 'tr' ? 'tr' : 'en';
};

export const LocaleProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<AppLanguage>(getInitialLanguage);
  const [usdTryRate, setUsdTryRate] = useState(FALLBACK_USD_TRY);
  const [rateUpdatedAt, setRateUpdatedAt] = useState<string | null>(null);
  const [rateError, setRateError] = useState<string | null>(null);

  const refreshRate = async () => {
    try {
      setRateError(null);
      const res = await fetch(RATE_URL);
      if (!res.ok) throw new Error(`Rate request failed (${res.status})`);
      const data = await res.json();
      const rate = Number(data?.rates?.TRY);
      if (!Number.isFinite(rate) || rate <= 0) throw new Error('TRY rate is missing.');
      setUsdTryRate(rate);
      setRateUpdatedAt(data?.time_last_update_utc ?? new Date().toISOString());
    } catch (error) {
      setRateError(error instanceof Error ? error.message : 'Could not load exchange rate.');
    }
  };

  useEffect(() => {
    refreshRate();
  }, []);

  const setLanguage = (next: AppLanguage) => {
    setLanguageState(next);
    if (typeof localStorage !== 'undefined') localStorage.setItem(LANGUAGE_KEY, next);
  };

  const value = useMemo<LocaleContextValue>(() => {
    const currency: CurrencyCode = language === 'tr' ? 'TRY' : 'USD';
    const formatAmount = (amount: number, inputCurrency: CurrencyCode = currency) => {
      const locale = inputCurrency === 'TRY' ? 'en-US' : language === 'tr' ? 'tr-TR' : 'en-US';
      return new Intl.NumberFormat(locale, {
        style: 'currency',
        currency: inputCurrency,
        currencyDisplay: inputCurrency === 'TRY' ? 'narrowSymbol' : 'symbol',
        maximumFractionDigits: inputCurrency === 'TRY' ? 0 : 2,
      }).format(Number.isFinite(amount) ? amount : 0);
    };

    return {
      language,
      currency,
      usdTryRate,
      rateUpdatedAt,
      rateError,
      setLanguage,
      refreshRate,
      t: (key) => STRINGS[language][key] ?? STRINGS.en[key],
      fromTry: (amountTry) => amountTry / usdTryRate,
      toTry: (amountUsd) => amountUsd * usdTryRate,
      formatAmount,
      formatFromTry: (amountTry) => (
        currency === 'TRY' ? formatAmount(amountTry, 'TRY') : formatAmount(amountTry / usdTryRate, 'USD')
      ),
    };
  }, [language, rateError, rateUpdatedAt, usdTryRate]);

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
};

export const useLocale = () => {
  const context = useContext(LocaleContext);
  if (!context) throw new Error('useLocale must be used within a LocaleProvider');
  return context;
};
