import React from 'react';
import { useBooking, deviceLabel } from '../context/BookingContext';
import { useLocale } from '../context/LocaleContext';
import { repairIssueText } from '../api/client';
import {
  Edit2, User, Phone, Mail, Calendar, Clock, MessageSquare, AlertCircle
} from 'lucide-react';

export const Step3ReviewSubmit: React.FC = () => {
  const {
    bookingData,
    repairIssues,
    updateField,
    estimate,
    estimateStatus,
    estimateError,
    setStepWithTransition,
    errors,
    touched,
    handleFieldBlur,
    triggerSubmit
  } = useBooking();
  const { formatAmount, t, language } = useLocale();

  const selectedIssues = bookingData.issueIds
    .map(id => repairIssues.find((i) => i.id === id))
    .filter((issue): issue is (typeof repairIssues)[number] => Boolean(issue));

  const formatDateString = (dateStr: string) => {
    if (!dateStr) return '';
    const date = new Date(dateStr);
    return date.toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'long' });
  };


  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    triggerSubmit();
  };
  const formatEstimateAmount = (amount: number) => formatAmount(amount, (estimate.currency || 'TRY') as 'TRY' | 'USD');
  const estimatePriceLabel = estimate.manualAssessmentRequired
    ? (language === 'tr' ? 'Manuel inceleme gerekli' : 'Manual assessment required')
    : `${formatEstimateAmount(estimate.minPrice)} - ${formatEstimateAmount(estimate.maxPrice)}`;
  const appointmentSlotLabel = (slot: string) => {
    if (language !== 'tr') return slot;
    if (slot.startsWith('Morning')) return 'Sabah (09:00 - 12:00)';
    if (slot.startsWith('Afternoon')) return 'Öğleden sonra (12:00 - 16:00)';
    if (slot.startsWith('Evening')) return 'Akşam (16:00 - 19:00)';
    return slot;
  };

  return (
    <div className="flex-1 flex flex-col pb-6">
      <div className="max-w-3xl mx-auto w-full px-4 pt-5 flex flex-col gap-6">

        {/* Technical Service Manifest Card */}
        <section className="bg-surface-container-lowest border border-outline/30 relative overflow-hidden flex flex-col rounded-none">
          {/* Header Ticket Badge */}
          <div className="bg-primary/5 border-b border-primary/10 px-6 py-4 flex items-center justify-center text-center">
            <h3 className="text-lg font-display font-bold uppercase text-on-background tracking-wider">{language === 'tr' ? 'Onarım özeti' : 'Repair Summary'}</h3>
          </div>

          {/* Ticket Body Content */}
          <div className="p-6 flex flex-col gap-6">
            
            {/* Device & Repair Group */}
            <div className="flex flex-col gap-5">
              <div className="flex items-start justify-between">
                <div>
                  <span className="text-[10px] font-mono uppercase tracking-wider text-outline block mb-1">TARGET_DEVICE</span>
                  <p className="text-xl font-display font-bold text-on-background uppercase">{deviceLabel(bookingData.brand, bookingData.model)}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setStepWithTransition(1)}
                  className="p-2 bg-surface hover:bg-primary/10 active:scale-95 transition-all text-outline hover:text-primary cursor-pointer border border-outline/30 rounded-none"
                  aria-label="Edit device details"
                >
                  <Edit2 className="w-4 h-4" />
                </button>
              </div>

              <div>
                <span className="text-[10px] font-mono uppercase tracking-wider text-outline block mb-2">IDENTIFIED_FAULTS</span>
                <div className="flex flex-wrap gap-2">
                  {selectedIssues.map(issue => (
                    <span key={issue.id} className="text-xs font-display font-bold text-on-background uppercase border border-outline/30 bg-surface-variant px-3 py-1.5 rounded-none">
                      {repairIssueText(issue, language).name}
                    </span>
                  ))}
                </div>
              </div>

              {bookingData.customDescription.trim() && (
                <div className="bg-surface border border-outline/30 p-3 rounded-none flex items-start gap-2 italic text-xs text-on-surface-variant">
                  <MessageSquare className="w-3.5 h-3.5 text-outline flex-shrink-0 mt-0.5" />
                  <span className="font-mono text-[10px] uppercase">"{bookingData.customDescription}"</span>
                </div>
              )}

              {bookingData.hasVoiceNote && (
                <div className="flex items-center gap-2 text-[10px] font-mono text-primary bg-primary/5 border border-primary/20 p-3 rounded-none uppercase">
                  <span className="w-2 h-2 bg-primary rounded-none animate-pulse" />
                  <span>{language === 'tr' ? 'Sesli teşhis kaydı eklendi' : 'Audio diagnostics log attached'}</span>
                </div>
              )}
            </div>

            <hr className="border-t border-outline/20" />

            {/* Service & Time Group */}
            <div className="flex flex-col gap-5">
              <div className="flex items-start justify-between">
                <div>
                  <span className="text-[10px] font-mono uppercase tracking-wider text-outline block mb-1">SERVICE_METHOD</span>
                  <p className="text-base font-display font-bold text-primary uppercase">
                    {bookingData.serviceMethod === 'pickup' && 'Collection & Pickup'}
                    {bookingData.serviceMethod === 'technician' && 'Home Technician Visit'}
                    {bookingData.serviceMethod === 'dropoff' && 'Store Drop-off'}
                    {bookingData.serviceMethod === 'post' && 'Mailed-in Service'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setStepWithTransition(2)}
                  className="p-2 bg-surface hover:bg-primary/10 active:scale-95 transition-all text-outline hover:text-primary cursor-pointer border border-outline/30 rounded-none"
                  aria-label="Edit service details"
                >
                  <Edit2 className="w-4 h-4" />
                </button>
              </div>

              {bookingData.serviceMethod !== 'post' && (
                <div className="grid grid-cols-2 gap-4 bg-surface p-4 rounded-none border border-outline/30">
                  <div>
                    <span className="text-[10px] font-mono uppercase tracking-wider text-outline flex items-center gap-1 mb-1">
                      <Calendar className="w-3 h-3" />
                      SCHEDULED_DATE
                    </span>
                    <p className="text-[11px] font-mono font-bold text-on-background uppercase">
                      {formatDateString(bookingData.appointmentDate)}
                    </p>
                  </div>

                  <div>
                    <span className="text-[10px] font-mono uppercase tracking-wider text-outline flex items-center gap-1 mb-1">
                      <Clock className="w-3 h-3" />
                      TIME_WINDOW
                    </span>
                    <p className="text-[11px] font-mono font-bold text-on-background uppercase">
                      {appointmentSlotLabel(bookingData.appointmentTimeSlot)}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Bottom portion showing price */}
          <div className="p-6 bg-surface border-t border-outline/30 flex flex-col items-center justify-center text-center gap-3">
            <div>
              <span className="text-xs font-mono uppercase tracking-wider text-outline block mb-1">{t('estimateTotal')}</span>
              <p className="text-[10px] text-outline font-mono uppercase">{language === 'tr' ? 'Onarım garantisi ve teşhis dahildir' : 'Includes repair warranty & diagnostics'}</p>
            </div>
            <span className="text-2xl font-extrabold text-primary font-display tracking-tight whitespace-nowrap">
              {estimateStatus === 'loading' ? 'Calculating...' : estimatePriceLabel}
            </span>
            {estimateStatus === 'error' && (
              <p role="alert" className="text-[10px] font-mono text-error max-w-md">{estimateError}</p>
            )}
            {estimateStatus === 'ready' && estimate.assumptions?.[2] && (
              <p className="text-[10px] font-mono text-outline max-w-md">{estimate.assumptions[2]}</p>
            )}
          </div>
        </section>

        {/* 2. Customer Contact details */}
        <section className="bg-surface-container-lowest p-5 border border-outline/30 flex flex-col gap-4 relative">
          <div className="absolute top-0 right-0 w-2 h-2 border-l border-b border-outline/30"></div>
          <div className="flex flex-col gap-1">
            <h3 className="text-sm font-display font-bold uppercase text-on-background">{language === 'tr' ? 'Müşteri iletişim bilgileri' : 'Client Identity Params'}</h3>
            <p className="text-[10px] font-mono text-outline uppercase">{language === 'tr' ? 'Bildirimler ve takip kodları için gerekli.' : 'Required for notifications & tracking codes.'}</p>
          </div>

          <form onSubmit={handleFormSubmit} className="flex flex-col gap-4">
            {/* Full Name */}
            <div className="flex flex-col gap-1.5">
              <label htmlFor="customerName" className="text-[10px] font-mono font-bold text-primary uppercase tracking-widest flex items-center gap-2">
                <User className="w-3 h-3" />
                {language === 'tr' ? 'AD SOYAD' : 'FULL_NAME'} <span className="text-error">*</span>
              </label>
              <input
                id="customerName"
                type="text"
                value={bookingData.customerName}
                onChange={(e) => updateField('customerName', e.target.value)}
                onBlur={() => handleFieldBlur('customerName')}
                placeholder="JOHN DOE"
                autoComplete="name"
                className={`w-full bg-background border rounded-none px-4 py-3 font-mono text-sm uppercase text-on-background outline-none transition-all placeholder:text-outline ${
                  touched.customerName && errors.customerName
                    ? 'border-error/60 bg-error/5 focus:ring-1 focus:ring-error'
                    : 'border-outline/40 focus:border-primary focus:ring-1 focus:ring-primary'
                }`}
              />
              {touched.customerName && errors.customerName && (
                <span className="text-[10px] text-error font-bold flex items-center gap-1 mt-0.5">
                  <AlertCircle className="w-3.5 h-3.5" />
                  {errors.customerName}
                </span>
              )}
            </div>

            {/* Phone Number */}
            <div className="flex flex-col gap-1.5">
              <label htmlFor="customerPhone" className="text-[10px] font-mono font-bold text-primary uppercase tracking-widest flex items-center gap-2">
                <Phone className="w-3 h-3" />
                {language === 'tr' ? 'TELEFON' : 'COMM_LINK'} <span className="text-error">*</span>
              </label>
              <input
                id="customerPhone"
                type="tel"
                value={bookingData.customerPhone}
                onChange={(e) => updateField('customerPhone', e.target.value)}
                onBlur={() => handleFieldBlur('customerPhone')}
                placeholder="+90 5XX XXX XX XX"
                autoComplete="tel"
                inputMode="tel"
                className={`w-full bg-background border rounded-none px-4 py-3 font-mono text-sm uppercase text-on-background outline-none transition-all placeholder:text-outline ${
                  touched.customerPhone && errors.customerPhone
                    ? 'border-error/60 bg-error/5 focus:ring-1 focus:ring-error'
                    : 'border-outline/40 focus:border-primary focus:ring-1 focus:ring-primary'
                }`}
              />
              {touched.customerPhone && errors.customerPhone && (
                <span className="text-[10px] text-error font-bold flex items-center gap-1 mt-0.5">
                  <AlertCircle className="w-3.5 h-3.5" />
                  {errors.customerPhone}
                </span>
              )}
            </div>

            {/* Email (Optional) */}
            <div className="flex flex-col gap-1.5">
              <label htmlFor="customerEmail" className="text-[10px] font-mono font-bold text-primary uppercase tracking-widest flex items-center gap-2">
                <Mail className="w-3 h-3" />
                {language === 'tr' ? 'E-POSTA' : 'ASYNC_COMM_LINK'} <span className="text-[8px] text-outline font-normal uppercase">({language === 'tr' ? 'İsteğe bağlı' : 'Optional'})</span>
              </label>
              <input
                id="customerEmail"
                type="email"
                value={bookingData.customerEmail}
                onChange={(e) => updateField('customerEmail', e.target.value)}
                onBlur={() => handleFieldBlur('customerEmail')}
                placeholder="customer@example.invalid"
                autoComplete="email"
                inputMode="email"
                className={`w-full bg-background border rounded-none px-4 py-3 font-mono text-sm uppercase text-on-background outline-none transition-all placeholder:text-outline ${
                  touched.customerEmail && errors.customerEmail
                    ? 'border-error/60 bg-error/5 focus:ring-1 focus:ring-error'
                    : 'border-outline/40 focus:border-primary focus:ring-1 focus:ring-primary'
                }`}
              />
              {touched.customerEmail && errors.customerEmail && (
                <span className="text-[10px] text-error font-bold flex items-center gap-1 mt-0.5">
                  <AlertCircle className="w-3.5 h-3.5" />
                  {errors.customerEmail}
                </span>
              )}
            </div>
          </form>
        </section>
      </div>
    </div>
  );
};
