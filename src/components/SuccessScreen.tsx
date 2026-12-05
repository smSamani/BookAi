import React, { useMemo, useState } from 'react';
import { useBooking, deviceLabel } from '../context/BookingContext';
import { useNavigation } from '../context/NavigationContext';
import { useLocale } from '../context/LocaleContext';
import { serviceMethodLabel } from '../api/mockApi';
import { repairIssueText } from '../api/client';
import { Check, Clipboard, Home, Smartphone, User, PackageSearch, Share2 } from 'lucide-react';

export const SuccessScreen: React.FC = () => {
  const { bookingData, resetBooking, estimate, confirmation, repairIssues } = useBooking();
  const { navigate } = useNavigation();
  const { language, formatAmount, t } = useLocale();
  const [copied, setCopied] = useState(false);
  const [shared, setShared] = useState(false);

  const handleReturnHome = () => {
    navigate('landing');
    resetBooking();
  };

  const selectedIssues = bookingData.issueIds
    .map((id) => repairIssues.find((i) => i.id === id))
    .filter((issue): issue is (typeof repairIssues)[number] => Boolean(issue));

  const reference = confirmation?.reference ?? null;
  const displayEstimate = confirmation?.estimate ?? estimate;

  const handleCopyCode = async () => {
    if (!reference) return;
    await navigator.clipboard.writeText(reference);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const formatDate = (dateStr: string) => {
    if (!dateStr) return 'TBD';
    const date = new Date(dateStr);
    return date.toLocaleDateString(language === 'tr' ? 'tr-TR' : 'en-US', { weekday: 'short', day: 'numeric', month: 'short' });
  };
  const formatEstimateAmount = (amount: number) => formatAmount(amount, (displayEstimate.currency || 'TRY') as 'TRY' | 'USD');
  const appointmentSlotShort = (slot: string) => {
    if (language !== 'tr') return slot.split(' ')[0];
    if (slot.startsWith('Morning')) return 'Sabah';
    if (slot.startsWith('Afternoon')) return 'Öğleden sonra';
    if (slot.startsWith('Evening')) return 'Akşam';
    return slot;
  };

  const receiptSummary = useMemo(() => {
    if (!reference) return '';
    const device = deviceLabel(bookingData.brand, bookingData.model);
    const issues = selectedIssues.map((issue) => repairIssueText(issue, language).name).join(', ') || 'Repair';
    const scheduled = bookingData.serviceMethod !== 'post'
      ? `${formatDate(bookingData.appointmentDate)} · ${appointmentSlotShort(bookingData.appointmentTimeSlot)}`
      : (language === 'tr' ? 'Posta ile servis' : 'Postal repair');
    const estimateRange = displayEstimate.manualAssessmentRequired
      ? (language === 'tr' ? 'Manuel inceleme gerekli' : 'Manual assessment required')
      : `${formatEstimateAmount(displayEstimate.minPrice)} – ${formatEstimateAmount(displayEstimate.maxPrice)}`;
    const lines = language === 'tr'
      ? [
          'iFixNow onarım fişi',
          `Referans: ${reference}`,
          `Cihaz: ${device}`,
          `İşlem: ${issues}`,
          `Servis: ${serviceMethodLabel(bookingData.serviceMethod)}`,
          `Zaman: ${scheduled}`,
          `Tahmini tutar: ${estimateRange}`,
        ]
      : [
          'iFixNow repair receipt',
          `Reference: ${reference}`,
          `Device: ${device}`,
          `Issue: ${issues}`,
          `Service: ${serviceMethodLabel(bookingData.serviceMethod)}`,
          `Scheduled: ${scheduled}`,
          `Estimate: ${estimateRange}`,
        ];
    return lines.join('\n');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reference, bookingData, selectedIssues, displayEstimate, language]);

  const handleShareReceipt = async () => {
    if (!reference || !receiptSummary) return;
    try {
      if (navigator.share) {
        await navigator.share({
          title: language === 'tr' ? 'iFixNow onarım fişi' : 'iFixNow repair receipt',
          text: receiptSummary,
        });
      } else {
        await navigator.clipboard.writeText(receiptSummary);
      }
      setShared(true);
      window.setTimeout(() => setShared(false), 1600);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      await navigator.clipboard.writeText(receiptSummary);
      setShared(true);
      window.setTimeout(() => setShared(false), 1600);
    }
  };

  // A success view is valid only after the Core API returned a customer reference.
  if (!confirmation?.reference) return null;

  // Unlisted device request — no full receipt, just an acknowledgement.
  if (bookingData.brand === 'Other') {
    return (
      <div className="flex-1 flex flex-col justify-center items-center py-10 px-4 max-w-xl mx-auto w-full h-full">
        <div className="w-16 h-16 rounded-full bg-success-container flex items-center justify-center text-success mb-6 pulse-success-ring">
          <Check className="w-8 h-8 stroke-[3]" />
        </div>

        <div className="text-center mb-8 w-full border-b border-outline-variant pb-6">
          <h2 className="text-2xl font-display font-bold text-on-background leading-snug">{language === 'tr' ? 'Talep gönderildi' : 'Request submitted'}</h2>
          <p className="text-sm text-on-surface-variant mt-3 leading-relaxed">
            {language === 'tr' ? 'Ekibimiz onarımını planlamak için en kısa sürede seninle iletişime geçecek.' : 'Our team will contact you as soon as possible to arrange your repair.'}
          </p>
        </div>

        <button
          type="button"
          onClick={handleReturnHome}
          className="border border-outline hover:bg-surface-container-high text-on-background py-3.5 px-6 rounded-md font-semibold text-sm transition-colors cursor-pointer flex items-center justify-center gap-2"
        >
          <Home className="w-4 h-4" />
          {t('home')}
        </button>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col justify-center items-center py-10 px-4 max-w-xl mx-auto w-full">
      {/* Success mark */}
      <div className="w-16 h-16 rounded-full bg-success-container flex items-center justify-center text-success mb-6 pulse-success-ring">
        <Check className="w-8 h-8 stroke-[3]" />
      </div>

      {/* Header */}
      <div className="text-center mb-8 w-full border-b border-outline-variant pb-6">
        <h2 className="text-2xl sm:text-3xl font-display font-bold text-on-background leading-snug">{language === 'tr' ? 'Randevu onaylandı' : 'Booking confirmed'}</h2>
        <p className="text-sm text-on-surface-variant mt-3 leading-relaxed">
          {language === 'tr' ? 'Onarım talebin oluşturuldu. Süreci takip etmek için referansını kaydet.' : 'Your repair request has been created. Save your reference to track progress anytime.'}
        </p>
      </div>

      {/* Receipt card */}
      <div className="w-full bg-surface-container-low border border-outline-variant rounded-lg p-6 mb-8 flex flex-col gap-6 relative overflow-hidden shadow-sm">
        <div className="absolute top-0 left-0 right-0 h-1 bg-primary" />

        {/* Reference */}
        <div className="flex flex-col gap-4 border-b border-outline-variant pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-1 min-w-0">
            <span className="text-xs font-mono uppercase tracking-widest text-on-surface-variant flex items-center gap-2">
              <PackageSearch className="w-3.5 h-3.5 text-primary" />
              {language === 'tr' ? 'Onarım referansı' : 'Repair reference'}
            </span>
            {reference ? (
              <p className="text-2xl font-bold text-on-background font-mono tracking-widest">{reference}</p>
            ) : (
              <div className="skeleton h-8 w-40 rounded-md mt-1" aria-label="Generating reference" />
            )}
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0">
            <button
              type="button"
              onClick={handleCopyCode}
              disabled={!reference}
              className={`h-10 rounded-md border px-3 text-sm font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-40 flex items-center justify-center gap-2 cursor-pointer ${
                copied
                  ? 'animate-scale-in border-primary bg-primary-container text-primary-text shadow-[0_0_0_4px_rgba(2,166,95,0.12)]'
                  : 'border-outline-variant text-primary-text hover:border-primary hover:bg-primary-container'
              }`}
              aria-label="Copy reference"
            >
              {copied ? <Check className="w-4 h-4" /> : <Clipboard className="w-4 h-4" />}
              {copied ? (language === 'tr' ? 'Kopyalandı' : 'Copied') : (language === 'tr' ? 'Kopyala' : 'Copy')}
            </button>
            <button
              type="button"
              onClick={handleShareReceipt}
              disabled={!reference}
              className={`h-10 rounded-md border px-3 text-sm font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-40 flex items-center justify-center gap-2 cursor-pointer ${
                shared
                  ? 'animate-scale-in border-primary bg-primary text-on-primary shadow-[0_0_0_4px_rgba(2,166,95,0.14)]'
                  : 'border-outline-variant bg-surface text-on-surface hover:border-primary hover:text-primary-text'
              }`}
              aria-label="Share receipt"
            >
              {shared ? <Check className="w-4 h-4" /> : <Share2 className="w-4 h-4" />}
              {shared ? (language === 'tr' ? 'Hazır' : 'Shared') : (language === 'tr' ? 'Paylaş' : 'Share')}
            </button>
          </div>
        </div>

        {/* Customer & device */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pb-6 border-b border-outline-variant">
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2 text-xs font-mono text-on-surface-variant uppercase tracking-widest mb-1">
              <User className="w-3.5 h-3.5" /> {t('customer')}
            </div>
            <p className="text-sm font-semibold text-on-background">{bookingData.customerName}</p>
            <p className="text-sm text-on-surface-variant">{bookingData.customerPhone}</p>
            {bookingData.customerEmail && (
              <p className="text-sm text-on-surface-variant break-all">{bookingData.customerEmail}</p>
            )}
          </div>
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2 text-xs font-mono text-on-surface-variant uppercase tracking-widest mb-1">
              <Smartphone className="w-3.5 h-3.5" /> {t('device')}
            </div>
            <p className="text-sm font-semibold text-on-background">{deviceLabel(bookingData.brand, bookingData.model)}</p>
            <div className="flex flex-wrap gap-1.5 mt-1">
              {selectedIssues.map((issue) => (
                <span key={issue.id} className="text-xs bg-surface-container text-on-surface-variant border border-outline-variant px-2 py-0.5 rounded-full">
                  {repairIssueText(issue, language).name}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Logistics & cost */}
        <div className="flex flex-col gap-4 text-sm">
          <div className="flex justify-between items-center gap-4">
            <span className="text-on-surface-variant">{language === 'tr' ? 'Servis yöntemi' : 'Service method'}</span>
            <span className="font-semibold text-on-background text-right">{serviceMethodLabel(bookingData.serviceMethod)}</span>
          </div>

          {bookingData.serviceMethod !== 'post' && (
            <div className="flex justify-between items-center gap-4">
              <span className="text-on-surface-variant">{language === 'tr' ? 'Planlanan zaman' : 'Scheduled'}</span>
              <span className="font-semibold text-primary-text bg-primary-container px-3 py-1 rounded-full text-xs text-right">
                {formatDate(bookingData.appointmentDate)} · {appointmentSlotShort(bookingData.appointmentTimeSlot)}
              </span>
            </div>
          )}

          <div className="flex justify-between items-center pt-2 border-t border-outline-variant">
            <span className="text-on-surface-variant">{t('estimateTotal')}</span>
            <span className="text-xl font-bold text-on-background">
              {displayEstimate.manualAssessmentRequired
                ? (language === 'tr' ? 'Manuel inceleme gerekli' : 'Manual assessment required')
                : `${formatEstimateAmount(displayEstimate.minPrice)} – ${formatEstimateAmount(displayEstimate.maxPrice)}`}
            </span>
          </div>
        </div>
      </div>

      {/* Return button */}
      <div className="w-full">
        <button
          type="button"
          onClick={handleReturnHome}
          className="w-full bg-primary text-on-primary hover:bg-primary-hover active:bg-primary-pressed py-4 px-4 rounded-md font-semibold text-base transition-colors cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
        >
          <Home className="w-4 h-4" />
          {t('home')}
        </button>
      </div>
    </div>
  );
};
