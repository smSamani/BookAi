import React, { useState } from 'react';
import { useBooking, deviceLabel } from '../context/BookingContext';
import { useLocale } from '../context/LocaleContext';
import { GOOGLE_MAPS_KEY, loadGoogleMaps } from '../lib/googleMaps';
import type { ServiceMethod } from '../types/booking';
import { repairIssueText } from '../api/client';
import {
  Upload, Trash2, Mail, Store, House, Car, RefreshCw, MapPin, Search
} from 'lucide-react';

// Appointment time windows. `endMinutes` = minutes-into-the-day the window ends,
// used to lock a slot once its time has passed (today only).
const TIME_SLOTS = [
  { id: 'Morning (9:00 AM - 12:00 PM)', label: 'Morning', hours: '9:00 AM - 12:00 PM', endMinutes: 12 * 60 },
  { id: 'Afternoon (12:00 PM - 4:00 PM)', label: 'Afternoon', hours: '12:00 PM - 4:00 PM', endMinutes: 16 * 60 },
  { id: 'Evening (4:00 PM - 7:00 PM)', label: 'Evening', hours: '4:00 PM - 7:00 PM', endMinutes: 19 * 60 },
];

// Local calendar date (YYYY-MM-DD) — avoids the UTC shift of toISOString().
const toLocalIso = (d: Date) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const ISTANBUL_RESTRICTION = {
  north: 41.32,
  south: 40.78,
  east: 29.45,
  west: 28.5,
};

type AddressSuggestion = {
  id: string;
  main: string;
  secondary: string;
  description: string;
  placeId?: string;
};

const LOCAL_ISTANBUL_SUGGESTIONS: AddressSuggestion[] = [
  { id: 'local:kadikoy', main: 'Kadikoy', secondary: 'Istanbul, Turkiye', description: 'Kadikoy, Istanbul' },
  { id: 'local:besiktas', main: 'Besiktas', secondary: 'Istanbul, Turkiye', description: 'Besiktas, Istanbul' },
  { id: 'local:uskudar', main: 'Uskudar', secondary: 'Istanbul, Turkiye', description: 'Uskudar, Istanbul' },
  { id: 'local:sisli', main: 'Sisli', secondary: 'Istanbul, Turkiye', description: 'Sisli, Istanbul' },
  { id: 'local:beyoglu', main: 'Beyoglu', secondary: 'Istanbul, Turkiye', description: 'Beyoglu, Istanbul' },
  { id: 'local:fatih', main: 'Fatih', secondary: 'Istanbul, Turkiye', description: 'Fatih, Istanbul' },
  { id: 'local:atasehir', main: 'Atasehir', secondary: 'Istanbul, Turkiye', description: 'Atasehir, Istanbul' },
  { id: 'local:bakirkoy', main: 'Bakirkoy', secondary: 'Istanbul, Turkiye', description: 'Bakirkoy, Istanbul' },
  { id: 'local:maltepe', main: 'Maltepe', secondary: 'Istanbul, Turkiye', description: 'Maltepe, Istanbul' },
  { id: 'local:umraniye', main: 'Umraniye', secondary: 'Istanbul, Turkiye', description: 'Umraniye, Istanbul' },
  { id: 'local:sariyer', main: 'Sariyer', secondary: 'Istanbul, Turkiye', description: 'Sariyer, Istanbul' },
  { id: 'local:basaksehir', main: 'Basaksehir', secondary: 'Istanbul, Turkiye', description: 'Basaksehir, Istanbul' },
];

export const Step2RepairDetails: React.FC = () => {
  const {
    bookingData,
    updateField,
    estimate,
    estimateStatus,
    estimateError,
    checkPostcode,
    checkCurrentLocation,
    isCheckingPostcode,
    uploadPhoto,
    removePhoto,
    errors,
    repairIssues,
  } = useBooking();
  const { language, formatAmount, t } = useLocale();

  const [postcodeInput, setPostcodeInput] = useState(bookingData.postcode);
  const [dragActive, setDragActive] = useState(false);
  const [locationError, setLocationError] = useState('');
  const [isLocating, setIsLocating] = useState(false);
  const [suggestions, setSuggestions] = useState<AddressSuggestion[]>([]);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [isSuggesting, setIsSuggesting] = useState(false);
  const [googleReady, setGoogleReady] = useState(false);
  const [suggestedMethodsPulse, setSuggestedMethodsPulse] = useState(false);
  const autocompleteRef = React.useRef<any>(null);
  const geocoderRef = React.useRef<any>(null);

  React.useEffect(() => {
    setPostcodeInput(bookingData.postcode);
  }, [bookingData.postcode]);

  React.useEffect(() => {
    if (!bookingData.postcodeChecked || bookingData.postcodeValid || bookingData.serviceAreaSupportedMethods.length === 0) return;
    setSuggestedMethodsPulse(true);
    const timer = window.setTimeout(() => setSuggestedMethodsPulse(false), 1600);
    return () => window.clearTimeout(timer);
  }, [bookingData.postcodeChecked, bookingData.postcodeValid, bookingData.serviceAreaSupportedMethods, bookingData.serviceMethod]);

  React.useEffect(() => {
    if (!GOOGLE_MAPS_KEY) return;
    let cancelled = false;
    loadGoogleMaps(['places'])
      .then((google) => {
        if (cancelled) return;
        autocompleteRef.current = new google.maps.places.AutocompleteService();
        geocoderRef.current = new google.maps.Geocoder();
        setGoogleReady(true);
      })
      .catch(() => setGoogleReady(false));
    return () => {
      cancelled = true;
    };
  }, []);

  React.useEffect(() => {
    const query = postcodeInput.trim();
    if (!suggestionsOpen || query.length < 3) {
      setSuggestions([]);
      setIsSuggesting(false);
      return;
    }

    const timer = window.setTimeout(() => {
      const localMatches = LOCAL_ISTANBUL_SUGGESTIONS.filter((item) =>
        item.description.toLowerCase().includes(query.toLowerCase()),
      ).slice(0, 4);

      if (!googleReady || !autocompleteRef.current) {
        setSuggestions(localMatches);
        return;
      }

      setIsSuggesting(true);
      autocompleteRef.current.getPlacePredictions(
        {
          input: query,
          componentRestrictions: { country: 'tr' },
          locationRestriction: ISTANBUL_RESTRICTION,
          types: ['geocode'],
          language: 'tr',
        },
        (predictions: any[] | null, status: string) => {
          setIsSuggesting(false);
          if (status !== 'OK' || !predictions) {
            setSuggestions(localMatches);
            return;
          }
          const googleSuggestions = predictions.slice(0, 6).map((prediction) => ({
            id: prediction.place_id,
            placeId: prediction.place_id,
            main: prediction.structured_formatting?.main_text || prediction.description,
            secondary: prediction.structured_formatting?.secondary_text || '',
            description: prediction.description,
          }));
          setSuggestions(googleSuggestions);
        },
      );
    }, 220);

    return () => window.clearTimeout(timer);
  }, [googleReady, postcodeInput, suggestionsOpen]);

  const selectedIssues = bookingData.issueIds
    .map(id => repairIssues.find((i) => i.id === id))
    .filter((issue): issue is (typeof repairIssues)[number] => Boolean(issue));

  const todayIso = toLocalIso(new Date());
  const formatEstimateAmount = (amount: number) => formatAmount(amount, (estimate.currency || 'TRY') as 'TRY' | 'USD');
  const estimatePriceLabel = estimate.manualAssessmentRequired
    ? (language === 'tr' ? 'Manuel inceleme gerekli' : 'Manual assessment required')
    : `${formatEstimateAmount(estimate.minPrice)}-${formatEstimateAmount(estimate.maxPrice)}`;
  const estimateTimeLabel = estimate.manualAssessmentRequired
    ? (language === 'tr' ? 'İnceleme sonrası' : 'After assessment')
    : estimate.timeEstimate;
  const partsAvailabilityLabel = estimate.partsAvailability === 'Unknown'
    ? (language === 'tr' ? 'Belirlenecek' : 'To be confirmed')
    : estimate.partsAvailability;
  const slotText = (slot: typeof TIME_SLOTS[number]) => {
    if (language !== 'tr') return { label: slot.label, hours: slot.hours };
    if (slot.label === 'Morning') return { label: 'Sabah', hours: '09:00 - 12:00' };
    if (slot.label === 'Afternoon') return { label: 'Öğleden sonra', hours: '12:00 - 16:00' };
    return { label: 'Akşam', hours: '16:00 - 19:00' };
  };

  // The next 7 days starting with today. Each field is computed explicitly so
  // the UI never parses a formatted string.
  const getNextDays = () => {
    const days = [];
    const calendarLocale = language === 'tr' ? 'tr-TR' : 'en-US';
    for (let i = 0; i < 7; i++) {
      const date = new Date();
      date.setDate(date.getDate() + i);
      days.push({
        iso: toLocalIso(date),
        weekday: date.toLocaleDateString(calendarLocale, { weekday: 'short' }),
        day: String(date.getDate()),
        month: date.toLocaleDateString(calendarLocale, { month: 'short' }),
      });
    }
    return days;
  };

  const nextDays = getNextDays();

  // A slot is locked only for TODAY, once its window has already passed.
  const isSlotLocked = (dayIso: string, endMinutes: number) => {
    if (dayIso !== todayIso) return false;
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes() >= endMinutes;
  };
  const dayHasOpenSlot = (dayIso: string) => TIME_SLOTS.some((s) => !isSlotLocked(dayIso, s.endMinutes));

  // Selecting a day keeps the chosen time slot valid: if it's locked for the new
  // day, jump to the first still-open slot.
  const selectDay = (iso: string) => {
    updateField('appointmentDate', iso);
    const current = TIME_SLOTS.find((s) => s.id === bookingData.appointmentTimeSlot);
    if (!current || isSlotLocked(iso, current.endMinutes)) {
      const firstOpen = TIME_SLOTS.find((s) => !isSlotLocked(iso, s.endMinutes));
      if (firstOpen) updateField('appointmentTimeSlot', firstOpen.id);
    }
  };

  // Initialize to the first day + slot that is still open (skips today if all of
  // today's windows have already passed).
  React.useEffect(() => {
    if (bookingData.appointmentDate && bookingData.appointmentTimeSlot) return;
    for (const day of nextDays) {
      const slot = TIME_SLOTS.find((s) => !isSlotLocked(day.iso, s.endMinutes));
      if (slot) {
        if (!bookingData.appointmentDate) updateField('appointmentDate', day.iso);
        if (!bookingData.appointmentTimeSlot) updateField('appointmentTimeSlot', slot.id);
        break;
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handlePostcodeCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocationError('');
    setSuggestionsOpen(false);
    await checkPostcode(postcodeInput);
  };

  const handleSuggestionSelect = async (suggestion: AddressSuggestion) => {
    setLocationError('');
    setSuggestionsOpen(false);
    setSuggestions([]);
    setPostcodeInput(suggestion.description);

    if (!suggestion.placeId || !geocoderRef.current) {
      await checkPostcode(suggestion.description);
      return;
    }

    setIsLocating(true);
    geocoderRef.current.geocode({ placeId: suggestion.placeId }, async (results: any[] | null, status: string) => {
      try {
        const result = status === 'OK' ? results?.[0] : null;
        const location = result?.geometry?.location;
        const formatted = result?.formatted_address || suggestion.description;
        setPostcodeInput(formatted);
        if (location) {
          await checkCurrentLocation(location.lat(), location.lng());
        } else {
          await checkPostcode(formatted);
        }
      } finally {
        setIsLocating(false);
      }
    });
  };

  const handleUseLocation = async () => {
    setLocationError('');
    if (!('geolocation' in navigator)) {
      setLocationError('Location access is not available in this browser.');
      return;
    }

    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        try {
          await checkCurrentLocation(position.coords.latitude, position.coords.longitude);
        } finally {
          setIsLocating(false);
        }
      },
      (error) => {
        setIsLocating(false);
        setLocationError(error.code === error.PERMISSION_DENIED
          ? 'Location permission was denied. Enter a postcode or city name instead.'
          : 'Could not read your location. Try entering the city or postcode.');
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 5 * 60 * 1000 },
    );
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      try {
        await uploadPhoto(file);
      } catch (err) {
        console.error(err);
      }
    }
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const file = e.dataTransfer.files[0];
      try {
        await uploadPhoto(file);
      } catch (err) {
        console.error(err);
      }
    }
  };

  const serviceMethods: Array<{ id: ServiceMethod; label: string; sub: string; icon: typeof Car }> = [
    { id: 'pickup', label: language === 'tr' ? 'Teslim alma & teslimat' : 'Collection & Delivery', sub: language === 'tr' ? 'Cihazını alır, onarımdan sonra geri getiririz.' : "We'll collect your device and return it once repaired.", icon: Car },
    { id: 'technician', label: language === 'tr' ? 'Teknisyen ziyareti' : 'Technician Visit', sub: language === 'tr' ? 'Uygun bölgelerde teknisyen adresine gelir.' : 'A technician visits your location where available.', icon: House },
    { id: 'dropoff', label: language === 'tr' ? 'Mağazaya teslim' : 'Drop-Off', sub: language === 'tr' ? 'Cihazını onarım merkezine getir.' : 'Bring your device to one of our repair centres.', icon: Store },
    { id: 'post', label: language === 'tr' ? 'Kargo ile onarım' : 'Postal Repair', sub: language === 'tr' ? 'Cihazını güvenli ön ödemeli kargo ile gönder.' : 'Send your device using our secure prepaid postal service.', icon: Mail }
  ];
  const serviceLabelById = (id: string) => serviceMethods.find((method) => method.id === id)?.label ?? id;
  const hasCheckedArea = bookingData.postcodeChecked;
  const supportedMethods = bookingData.serviceAreaSupportedMethods;
  const hasCoverageData = hasCheckedArea && supportedMethods.length > 0;
  const noMethodsAvailable = hasCheckedArea && !bookingData.postcodeValid && supportedMethods.length === 0;
  const selectedMethodUnavailable = hasCheckedArea && hasCoverageData && !supportedMethods.includes(bookingData.serviceMethod);
  const availableMethodNames = supportedMethods.map(serviceLabelById).join(language === 'tr' ? ', ' : ', ');

  // Determine validation requirements to allow proceeding
  const isPostcodeRequired = true;


  return (
    <div className="flex-1 flex flex-col pb-6">
      <div className="max-w-3xl mx-auto w-full px-4 pt-5 flex flex-col gap-6">

        {bookingData.brand === 'Other' ? (
          <section className="bg-surface-container-lowest p-5 rounded-none border border-primary/50 shadow-none flex flex-col gap-4 mt-2">
            <h3 className="text-primary font-bold font-display uppercase tracking-widest text-sm">{language === 'tr' ? 'Listede olmayan cihaz talebi' : 'Unlisted Device Request'}</h3>
            <p className="text-xs font-mono text-outline mb-2 leading-relaxed">
              {language === 'tr' ? 'Cihaz modelin listede yoksa teknisyenlerimizin sana en kısa sürede ulaşması için formu doldur.' : 'Since your device model is not listed, please fill out the form below so our technicians can contact you as soon as possible.'}
            </p>
            <div className="flex flex-col gap-4">
              <div>
                <label className="text-[10px] font-mono text-primary uppercase tracking-widest mb-1.5 block">{language === 'tr' ? 'Ad Soyad' : 'Full Name'}</label>
                <input 
                  type="text" 
                  value={bookingData.customerName}
                  onChange={(e) => updateField('customerName', e.target.value)}
                  className={`w-full bg-surface border px-3 py-3 text-xs font-mono text-on-background placeholder-outline focus:border-primary outline-none transition-all rounded-none ${errors.customerName ? 'border-error' : 'border-outline/40'}`}
                  placeholder="John Doe"
                />
                {errors.customerName && <span className="text-[9px] text-error font-mono mt-1 block">{errors.customerName}</span>}
              </div>
              <div>
                <label className="text-[10px] font-mono text-primary uppercase tracking-widest mb-1.5 block">{t('deviceModel')}</label>
                <input 
                  type="text" 
                  value={bookingData.customModel}
                  onChange={(e) => updateField('customModel', e.target.value)}
                  className="w-full bg-surface border border-outline/40 px-3 py-3 text-xs font-mono text-on-background placeholder-outline focus:border-primary outline-none transition-all rounded-none"
                  placeholder={language === 'tr' ? 'Tam cihaz modeli...' : 'Exact device model...'}
                />
              </div>
              <div>
                <label className="text-[10px] font-mono text-primary uppercase tracking-widest mb-1.5 block">{language === 'tr' ? 'Telefon numarası' : 'Phone Number'}</label>
                <input 
                  type="tel" 
                  value={bookingData.customerPhone}
                  onChange={(e) => updateField('customerPhone', e.target.value)}
                  className={`w-full bg-surface border px-3 py-3 text-xs font-mono text-on-background placeholder-outline focus:border-primary outline-none transition-all rounded-none ${errors.customerPhone ? 'border-error' : 'border-outline/40'}`}
                  placeholder="+90 5XX XXX XX XX"
                />
                {errors.customerPhone && <span className="text-[9px] text-error font-mono mt-1 block">{errors.customerPhone}</span>}
              </div>
            </div>
          </section>
        ) : (
          <>
            {/* 1. Diagnostics Manifest Card */}
            <section className="bg-surface-container-lowest border border-outline/30 p-5 relative overflow-hidden">
              {/* Tech Pattern */}
              <div className="absolute top-0 right-0 w-32 h-32 opacity-10 pointer-events-none" style={{ backgroundImage: 'radial-gradient(var(--color-primary) 1px, transparent 1px)', backgroundSize: '8px 8px' }}></div>
              
              <div className="flex items-start justify-between border-b border-dashed border-outline/30 pb-3 mb-4">
                <div>
                  <p className="text-[10px] uppercase font-mono tracking-widest text-primary mb-1">{language === 'tr' ? 'Onarım özeti' : 'Repair Summary'}</p>
                  <h3 className="text-lg font-display uppercase font-bold text-on-background">{deviceLabel(bookingData.brand, bookingData.model)}</h3>
                </div>
                <div className="flex flex-col gap-1 items-end pt-1">
                  {selectedIssues.map(issue => (
                    <span key={issue.id} className="text-[9px] font-mono bg-primary/10 border border-primary/30 px-2 py-0.5 text-primary uppercase whitespace-nowrap">
                      + {repairIssueText(issue, language).name}
                    </span>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-center">
                <div className="flex flex-col items-center justify-center gap-1 bg-background border border-outline/20 p-4">
                  <span className="text-[10px] text-outline font-mono uppercase tracking-widest mb-2">{t('estimatedPrice')}</span>
                  <p className="text-xl font-display font-bold text-primary">
                    {estimateStatus === 'loading' ? 'Calculating...' : estimatePriceLabel}
                  </p>
                </div>

                <div className="flex flex-col items-center justify-center gap-1 bg-background border border-outline/20 p-4">
                  <span className="text-[10px] text-outline font-mono uppercase tracking-widest mb-2">{t('estimatedRepairTime')}</span>
                  <p className="text-sm font-mono text-on-background">{estimateStatus === 'loading' ? '...' : estimateTimeLabel}</p>
                </div>

                <div className="flex flex-col items-center justify-center gap-1 bg-background border border-outline/20 p-4">
                  <span className="text-[10px] text-outline font-mono uppercase tracking-widest mb-2">{t('partsAvailability')}</span>
                  <p className="text-sm font-mono text-primary">{estimateStatus === 'loading' ? '...' : partsAvailabilityLabel}</p>
                </div>
              </div>
              {estimateStatus === 'error' && (
                <p role="alert" className="mt-4 border border-error/30 bg-error/5 p-3 text-[10px] font-mono text-error">
                  {estimateError}
                </p>
              )}
              {estimateStatus === 'ready' && estimate.assumptions?.[2] && (
                <p className="mt-4 text-[10px] font-mono text-outline leading-relaxed">{estimate.assumptions[2]}</p>
              )}
            </section>

            {/* 2. Service Method Selection Grid */}
            <section className="flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <span className="text-[10px] text-primary uppercase font-mono tracking-widest">{language === 'tr' ? 'Onarım yöntemini seç' : 'Choose Repair Method'}</span>
                <div className="flex-1 h-[1px] bg-outline/20"></div>
              </div>
              
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {serviceMethods.map((method) => {
                  const Icon = method.icon;
                  const isSelected = bookingData.serviceMethod === method.id;
                  const isAvailable = !hasCheckedArea || (hasCoverageData && supportedMethods.includes(method.id));
                  const shouldSuggest = suggestedMethodsPulse && hasCoverageData && supportedMethods.includes(method.id);
                  return (
                    <button
                      key={method.id}
                      type="button"
                      disabled={!isAvailable}
                      onClick={() => {
                        if (!isAvailable) return;
                        updateField('serviceMethod', method.id);
                        if (hasCoverageData) {
                          updateField('postcodeValid', true);
                          updateField('serviceAreaReason', language === 'tr' ? 'Bu servis yöntemi bölgenizde mevcut.' : 'This service method is available in your area.');
                        } else {
                          updateField('postcodeChecked', false);
                          updateField('serviceAreaReason', '');
                        }
                      }}
                      className={`flex flex-col items-center justify-center p-4 border transition-all duration-300 relative group cursor-pointer rounded-none ${
                        !isAvailable
                          ? 'border-outline/20 bg-surface-container-low text-outline/45 cursor-not-allowed opacity-70'
                          : isSelected
                          ? 'border-primary bg-primary/5 text-primary ring-1 ring-primary/20'
                          : 'border-outline/30 bg-surface-container-lowest text-on-surface-variant hover:border-primary hover:bg-primary/5'
                      } ${shouldSuggest ? 'animate-service-method-suggest' : ''}`}
                    >
                      <Icon className="w-5 h-5 mb-3" />
                      <h4 className="font-display font-bold uppercase text-xs mb-1 tracking-wider text-center">{method.label}</h4>
                      <p className="text-[9px] font-mono opacity-60 text-center uppercase">{method.sub}</p>
                      {!isAvailable && (
                        <span className="mt-2 rounded-full border border-outline/20 px-2 py-0.5 text-[8px] font-mono uppercase tracking-widest">
                          {language === 'tr' ? 'Müsait değil' : 'Unavailable'}
                        </span>
                      )}

                      {isSelected && (
                        <div className="absolute top-2 right-2 w-2 h-2 bg-primary"></div>
                      )}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* 3. Postcode Input (conditional) */}
            {isPostcodeRequired && (
              <section className="bg-surface-container-lowest p-5 border border-outline/30 flex flex-col gap-4 relative">
                <div className="absolute top-0 right-0 w-2 h-2 border-l border-b border-outline/30"></div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="postcode" className="text-xs font-mono font-bold text-primary uppercase tracking-widest">
                    {t('availabilityTitle')}
                  </label>
                  <p className="text-[10px] font-mono text-outline uppercase">{t('availabilityHelp')}</p>
                </div>

                <form onSubmit={handlePostcodeCheck} className="grid gap-2 md:grid-cols-[minmax(0,1fr)_auto_auto]">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-outline" />
                    <input
                      id="postcode"
                      type="text"
                      value={postcodeInput}
                      onFocus={() => setSuggestionsOpen(true)}
                      onChange={(e) => {
                        setPostcodeInput(e.target.value);
                        setSuggestionsOpen(true);
                      }}
                      placeholder={language === 'tr' ? 'Kadikoy, Moda, 34000 veya tam adres' : 'Kadikoy, Moda, 34000, or full address'}
                      className="h-12 w-full bg-background border border-outline/40 rounded-none pl-10 pr-4 font-mono text-sm text-on-background focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all placeholder:text-outline"
                      role="combobox"
                      aria-expanded={suggestionsOpen && suggestions.length > 0}
                      aria-controls="service-area-suggestions"
                    />
                    {(isSuggesting || suggestions.length > 0) && suggestionsOpen && (
                      <div
                        id="service-area-suggestions"
                        className="absolute left-0 right-0 top-[calc(100%+0.35rem)] z-40 overflow-hidden rounded-md border border-outline-variant bg-surface shadow-lg"
                      >
                        {isSuggesting && (
                          <div className="flex items-center gap-2 px-3 py-3 text-xs font-semibold text-on-surface-variant">
                            <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                            {language === 'tr' ? 'Adres önerileri aranıyor...' : 'Finding address suggestions...'}
                          </div>
                        )}
                        {suggestions.map((suggestion) => (
                          <button
                            key={suggestion.id}
                            type="button"
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => handleSuggestionSelect(suggestion)}
                            className="grid w-full grid-cols-[auto_minmax(0,1fr)] gap-2 border-t border-outline-variant px-3 py-3 text-left transition-colors hover:bg-primary-container/60"
                          >
                            <MapPin className="mt-0.5 h-4 w-4 text-primary-text" />
                            <span className="min-w-0">
                              <span className="block truncate text-sm font-bold text-on-background">{suggestion.main}</span>
                              <span className="block truncate text-xs text-on-surface-variant">{suggestion.secondary}</span>
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={handleUseLocation}
                    disabled={isCheckingPostcode || isLocating}
                    className="h-12 w-full md:w-auto bg-surface text-on-background font-display font-bold text-xs uppercase tracking-wider px-5 whitespace-nowrap rounded-none transition-all cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50 border border-outline/40 hover:border-primary hover:text-primary"
                  >
                    {isLocating ? <RefreshCw className="w-4 h-4 animate-spin" /> : <MapPin className="w-4 h-4" />}
                    {t('useMyLocation')}
                  </button>
                  <button
                    type="submit"
                    disabled={isCheckingPostcode || isLocating || !postcodeInput.trim()}
                    className="h-12 w-full md:w-auto bg-primary text-on-primary font-display font-bold text-xs uppercase tracking-wider px-6 whitespace-nowrap flex-shrink-0 rounded-none transition-all cursor-pointer flex items-center justify-center disabled:opacity-50 border border-primary hover:bg-on-primary-fixed-variant"
                  >
                    {isCheckingPostcode ? (
                      <RefreshCw className="w-4 h-4 animate-spin" />
                    ) : (
                      t('checkAvailability')
                    )}
                  </button>
                </form>

                {(locationError || bookingData.postcodeChecked) && (
                  <div className={`p-3 text-[10px] font-mono uppercase tracking-widest flex items-center gap-2 border transition-all ${
                    !locationError && bookingData.postcodeValid 
                      ? 'bg-primary/10 text-primary border-primary/30'
                      : 'bg-error-container text-on-error-container border-error/30'
                  }`}>
                    {!locationError && bookingData.postcodeValid ? (
                      <>
                        <span className="w-2 h-2 bg-primary"></span>
                        <span>
                          {t('serviceAvailable')}{bookingData.serviceAreaProvince ? ` ${language === 'tr' ? 'bölgesi' : 'in'} ${bookingData.serviceAreaProvince}` : ''}.
                        </span>
                      </>
                    ) : (
                      <>
                        <span className="w-2 h-2 bg-error rounded-full"></span>
                        <span>
                          {locationError || (noMethodsAvailable
                            ? (language === 'tr'
                              ? 'Maalesef bölgenizde şu anda servis hizmeti vermiyoruz.'
                              : 'Sorry, we do not currently serve your area.')
                            : selectedMethodUnavailable
                              ? (language === 'tr'
                                ? `Maalesef bölgenizde ${serviceLabelById(bookingData.serviceMethod)} yok. Müsait seçenekler: ${availableMethodNames}.`
                                : `Sorry, ${serviceLabelById(bookingData.serviceMethod)} is not available in your area. Available options: ${availableMethodNames}.`)
                              : bookingData.serviceAreaReason || t('outsideServiceArea'))}
                        </span>
                      </>
                    )}
                  </div>
                )}
              </section>
            )}

            {/* 4. Scheduling System */}
            {bookingData.serviceMethod !== 'post' && (
              <section className="flex flex-col gap-4">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-primary uppercase font-mono tracking-widest">{language === 'tr' ? 'Randevu seç' : 'Choose Appointment'}</span>
                  <div className="flex-1 h-[1px] bg-outline/20"></div>
                </div>

                {/* Circular Horizontal Calendar Scroll */}
                <div className="flex gap-2 overflow-x-auto pb-2 no-scrollbar -mx-4 px-4 mask-right">
                  {nextDays.map((day) => {
                    const isSelected = bookingData.appointmentDate === day.iso;
                    const isToday = day.iso === todayIso;
                    const disabled = !dayHasOpenSlot(day.iso);

                    return (
                      <button
                        key={day.iso}
                        type="button"
                        disabled={disabled}
                        onClick={() => selectDay(day.iso)}
                        className={`w-16 h-16 flex-shrink-0 flex flex-col items-center justify-center border text-center transition-all duration-300 rounded-none ${
                          disabled
                            ? 'border-outline/20 bg-surface-container-low text-outline/40 cursor-not-allowed'
                            : isSelected
                              ? 'border-primary bg-primary/10 text-primary cursor-pointer'
                              : 'border-outline/30 bg-surface-container-lowest text-outline hover:border-primary hover:bg-primary/5 cursor-pointer'
                        }`}
                      >
                        <span className="block text-[9px] font-mono uppercase tracking-widest">{isToday ? (language === 'tr' ? 'Bugün' : 'Today') : day.weekday}</span>
                        <span className="block text-lg font-display font-bold mt-0.5 leading-none">{day.day}</span>
                        <span className="block text-[8px] font-mono uppercase tracking-wider mt-0.5 opacity-70">{day.month}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Time Slot Selector Row */}
                <div className="flex flex-col gap-2 pt-2">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {TIME_SLOTS.map((slot) => {
                      const isSelected = bookingData.appointmentTimeSlot === slot.id;
                      const locked = isSlotLocked(bookingData.appointmentDate, slot.endMinutes);
                      const display = slotText(slot);
                      return (
                        <button
                          key={slot.id}
                          type="button"
                          disabled={locked}
                          onClick={() => updateField('appointmentTimeSlot', slot.id)}
                          className={`py-3 px-2 border text-center transition-all duration-300 rounded-none ${
                            locked
                              ? 'border-outline/20 bg-surface-container-low text-outline/40 cursor-not-allowed'
                              : isSelected
                                ? 'border-primary bg-primary/10 text-primary cursor-pointer'
                                : 'border-outline/30 bg-surface-container-lowest text-outline hover:border-primary hover:bg-primary/5 cursor-pointer'
                          }`}
                        >
                          <span className="block text-xs font-display font-bold uppercase tracking-widest">{display.label}</span>
                          <span className="block text-[9px] font-mono mt-1 opacity-70">{display.hours}</span>
                          {locked && <span className="block text-[8px] font-mono uppercase tracking-widest mt-1 text-error/70">{language === 'tr' ? 'Geçti' : 'Passed'}</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </section>
            )}

            {/* Mailing Instructions */}
            {bookingData.serviceMethod === 'post' && (
              <section className="bg-primary/10 border border-primary/30 p-5 flex gap-3 text-on-background relative">
                <div className="absolute top-0 right-0 w-2 h-2 border-l border-b border-primary"></div>
                <div className="flex flex-col gap-2">
                  <span className="text-[10px] font-mono text-primary uppercase tracking-widest">DISPATCH_INSTRUCTIONS</span>
                  <p className="text-xs font-mono leading-relaxed opacity-80">
                    We will transmit a prepaid printable shipping label. Pack the device securely, attach the label, and deposit at any local post office. Diagnostics commence within 24 hours of receiving.
                  </p>
                </div>
              </section>
            )}

            {/* 5. Photos Upload zone (optional) */}
            <section className="bg-surface-container-lowest border border-outline/30 p-5 flex flex-col gap-4 relative">
              <div className="absolute top-0 right-0 w-2 h-2 border-l border-b border-outline/30"></div>
              <div className="flex items-center justify-between">
                <div className="flex flex-col gap-1">
                  <span className="text-[10px] font-mono text-primary uppercase tracking-widest">{language === 'tr' ? 'Cihaz fotoğraflarını yükle' : 'Upload Device Photos'}</span>
                  <p className="text-[10px] font-mono text-outline uppercase">{language === 'tr' ? 'Cihaz hasarı görsellerini ekle.' : 'Input device damage images.'}</p>
                </div>
                <span className="text-[10px] font-mono text-outline border border-outline/30 px-2 py-0.5 uppercase">
                  {language === 'tr' ? 'İsteğe bağlı' : 'Optional'}
                </span>
              </div>

              <div
                onDragEnter={handleDrag}
                onDragOver={handleDrag}
                onDragLeave={handleDrag}
                onDrop={handleDrop}
                className={`border border-dashed p-6 flex flex-col items-center justify-center transition-all cursor-pointer relative ${
                  dragActive
                    ? 'border-primary bg-primary/5'
                    : 'border-outline/50 bg-background hover:border-primary'
                }`}
              >
                <input
                  type="file"
                  id="photo-file"
                  accept="image/*"
                  onChange={handleFileChange}
                  className="absolute inset-0 opacity-0 cursor-pointer"
                />
                <Upload className="w-5 h-5 text-outline mb-2 pointer-events-none" />
                <span className="text-[10px] font-mono uppercase tracking-widest text-on-background pointer-events-none">{language === 'tr' ? 'Yüklemek için tıkla veya görselleri sürükle' : 'Click or drag images here to upload'}</span>
                <span className="text-[9px] text-outline font-mono mt-1 pointer-events-none">PNG, JPG (Max 5MB)</span>
              </div>

              {/* Photo strip */}
              {bookingData.photos.length > 0 && (
                <div className="flex gap-2 overflow-x-auto pt-2 no-scrollbar">
                  {bookingData.photos.map((photo, index) => (
                    <div key={index} className="relative w-16 h-16 border border-outline/30 flex-shrink-0 group">
                      <img src={photo} alt={`Upload preview ${index + 1}`} className="w-full h-full object-cover grayscale opacity-70 group-hover:grayscale-0 group-hover:opacity-100 transition-all" />
                      <button
                        type="button"
                        onClick={() => removePhoto(index)}
                        className="absolute top-1 right-1 bg-background border border-outline/30 text-on-background hover:text-error hover:border-error p-1 cursor-pointer transition-colors"
                        aria-label="Remove photo"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
};
