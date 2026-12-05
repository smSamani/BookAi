import React, { useState } from 'react';
import {
  ChevronLeft, Search, PackageSearch, AlertCircle, Wrench, User, Loader2,
  XCircle, CalendarClock, Smartphone, MessageCircle, X,
} from 'lucide-react';
import { useNavigation } from '../context/NavigationContext';
import { useLocale } from '../context/LocaleContext';
import { api, statusMeta, serviceLabel, deviceLabel, type BackendBooking } from '../api/client';
import { Button, Card, StatusBadge, SectionLabel, StateBlock, Skeleton } from '../components/ui';
import { RepairProgress } from '../components/RepairProgress';
import { RepairChat } from '../components/RepairChat';
import { LanguageSwitcher } from '../components/LanguageSwitcher';

type LoadState = 'idle' | 'loading' | 'found' | 'notfound';

export const RepairTrackingPage: React.FC = () => {
  const { back } = useNavigation();
  const { language, currency, usdTryRate, formatAmount, t } = useLocale();
  const [query, setQuery] = useState('');
  const [state, setState] = useState<LoadState>('idle');
  const [record, setRecord] = useState<BackendBooking | null>(null);
  const [chatOpen, setChatOpen] = useState(false);

  const lookup = async (reference: string) => {
    if (!reference.trim()) return;
    setState('loading');
    setRecord(null);
    setChatOpen(false);
    try {
      const result = await api.getBookingStatus(reference.trim());
      setRecord(result);
      setState('found');
    } catch {
      setChatOpen(false);
      setState('notfound');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    lookup(query);
  };

  const meta = record ? statusMeta(record.status) : null;
  const formatEstimate = (amount: number, sourceCurrency = 'TRY') => {
    if (currency === sourceCurrency) return formatAmount(amount, currency);
    if (sourceCurrency === 'TRY') return formatAmount(amount / usdTryRate, 'USD');
    return formatAmount(amount * usdTryRate, 'TRY');
  };

  return (
    <div className="h-[100svh] w-full overflow-y-auto bg-background text-on-background">
      <header className="sticky top-0 z-20 bg-surface/90 backdrop-blur border-b border-outline-variant">
        <div className="max-w-5xl mx-auto px-5 h-16 flex items-center gap-3">
          <button onClick={back} className="p-2 -ml-2 rounded-md hover:bg-surface-container-high text-on-surface transition-colors cursor-pointer" aria-label="Go back">
            <ChevronLeft className="w-5 h-5" />
          </button>
          <h1 className="text-lg font-display font-bold">{t('trackRepair')}</h1>
          <div className="ml-auto">
            <LanguageSwitcher />
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-5 py-8 flex flex-col gap-6">
        <Card className="animate-slide-up-fade overflow-hidden">
          <div className="grid gap-5 p-6 lg:grid-cols-[1fr_460px] lg:items-end">
            <div>
              <SectionLabel>{language === 'tr' ? 'Onarım referansı' : 'Repair reference'}</SectionLabel>
              <h2 className="mt-2 text-2xl font-display font-bold">{t('trackRepair')}</h2>
              <p className="mt-1 text-sm text-on-surface-variant">
                {language === 'tr'
                  ? 'Durumu kontrol et, onarım adımlarını gör ve teknisyenle tek yerden mesajlaş.'
                  : 'Check status, see the lifecycle, and message the technician from one place.'}
              </p>
            </div>
            <form onSubmit={handleSubmit} className="flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value.toUpperCase())}
                  placeholder="ATA-20260713-XXXXXX"
                  className="w-full h-12 pl-9 pr-3 rounded-md border border-outline-variant bg-surface font-mono text-sm text-on-background placeholder:text-on-surface-variant focus:border-primary focus:ring-2 focus:ring-primary/30 outline-none transition-all"
                />
              </div>
              <Button type="submit" disabled={!query.trim() || state === 'loading'} className="h-12">
                {state === 'loading' ? <Loader2 className="w-4 h-4 animate-spin" /> : t('trackRepair')}
              </Button>
            </form>
          </div>
        </Card>

        {state === 'loading' && (
          <Card className="p-6 flex flex-col gap-4">
            <Skeleton className="h-6 w-40" />
            <Skeleton className="h-4 w-full" />
            <div className="flex flex-col gap-3 mt-2">
              {[0, 1, 2].map((i) => <Skeleton key={i} className="h-12 w-full" />)}
            </div>
          </Card>
        )}

        {state === 'notfound' && (
          <Card>
            <StateBlock
              tone="error"
              icon={<AlertCircle className="w-6 h-6" />}
              title={language === 'tr' ? 'Referans bulunamadı' : 'Reference not found'}
              description={language === 'tr' ? 'Onay mesajındaki referansı kontrol et. Format ATA-YYYYMMDD-XXXXXX gibi görünür.' : 'Double-check the reference from your confirmation (it looks like ATA-YYYYMMDD-XXXXXX), and make sure the server is running.'}
              action={<Button variant="outline" onClick={() => setState('idle')}>{language === 'tr' ? 'Tekrar dene' : 'Try again'}</Button>}
            />
          </Card>
        )}

        {state === 'found' && record && meta && (
          <>
            <Card className="animate-slide-up-fade overflow-hidden">
              <div className="grid gap-5 p-6 lg:grid-cols-[1fr_auto]">
                <div className="min-w-0">
                  <SectionLabel>{t('reference')}</SectionLabel>
                  <p className="mt-1 break-all text-2xl font-mono font-bold tracking-widest">{record.reference}</p>
                  <div className="mt-4 flex flex-wrap gap-1.5">
                    {record.issues.map((issue) => (
                      <span key={issue.id} className="text-xs bg-surface-container text-on-surface-variant border border-outline-variant px-2 py-0.5 rounded-full">
                        {issue.name}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="flex flex-col items-start gap-2 lg:items-end">
                  <StatusBadge tone={meta.tone} label={meta.label} />
                  <p className="font-display text-xl font-bold">
                    {formatEstimate(record.estimate.minPrice, record.estimate.currency)} – {formatEstimate(record.estimate.maxPrice, record.estimate.currency)}
                  </p>
                </div>
              </div>

              <div className="grid gap-0 border-t border-outline-variant sm:grid-cols-2 lg:grid-cols-4">
                <div className="border-b border-outline-variant p-4 sm:border-r lg:border-b-0">
                  <Smartphone className="mb-2 h-4 w-4 text-on-surface-variant" />
                  <SectionLabel>{t('device')}</SectionLabel>
                  <p className="mt-1 text-sm font-semibold">{deviceLabel(record.device.brand, record.device.model)}</p>
                </div>
                <div className="border-b border-outline-variant p-4 lg:border-r lg:border-b-0">
                  <CalendarClock className="mb-2 h-4 w-4 text-on-surface-variant" />
                  <SectionLabel>{t('service')}</SectionLabel>
                  <p className="mt-1 text-sm font-semibold">{serviceLabel(record.serviceMethod)}</p>
                </div>
                <div className="border-b border-outline-variant p-4 sm:border-r sm:border-b-0">
                  <Wrench className="mb-2 h-4 w-4 text-on-surface-variant" />
                  <SectionLabel>{t('technician')}</SectionLabel>
                  <p className="mt-1 text-sm font-semibold">{record.assignedTechnician ?? (language === 'tr' ? 'Henüz atanmadı' : 'Not yet assigned')}</p>
                </div>
                <div className="p-4">
                  <User className="mb-2 h-4 w-4 text-on-surface-variant" />
                  <SectionLabel>{language === 'tr' ? 'Son güncelleme' : 'Last update'}</SectionLabel>
                  <p className="mt-1 text-sm font-semibold">{new Date(record.updatedAt).toLocaleString(language === 'tr' ? 'tr-TR' : 'en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</p>
                </div>
              </div>
            </Card>

            <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
              <Card className="animate-slide-up-fade p-6">
                <div className="flex items-center justify-between mb-5">
                  <div>
                    <SectionLabel>{t('progress')}</SectionLabel>
                    <h3 className="mt-1 text-lg font-display font-bold">{language === 'tr' ? 'Onarım süreci' : 'Repair lifecycle'}</h3>
                  </div>
                  {record.status === 'cancelled' && (
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-error">
                      <XCircle className="w-3.5 h-3.5" /> {language === 'tr' ? 'İptal edildi' : 'Cancelled'}
                    </span>
                  )}
                </div>
                <RepairProgress history={record.statusHistory} status={record.status} />
              </Card>

              <div className="hidden xl:block">
                <RepairChat booking={record} mode="customer" onBookingUpdate={setRecord} className="animate-slide-up-fade" />
              </div>
            </div>
          </>
        )}

        {state === 'idle' && (
          <Card>
            <StateBlock
              icon={<PackageSearch className="w-6 h-6" />}
              title={language === 'tr' ? 'Henüz gösterilecek bir şey yok' : 'Nothing to show yet'}
              description={language === 'tr' ? 'Onarım sürecini görmek için yukarıya referans kodunu gir.' : 'Enter a repair reference above to track its progress in real time.'}
            />
          </Card>
        )}
      </main>

      {state === 'found' && record && (
        <>
          <button
            type="button"
            onClick={() => setChatOpen(true)}
            className={`fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] right-4 z-40 flex h-14 min-w-14 items-center justify-center gap-2 rounded-full bg-primary px-4 text-on-primary shadow-lg shadow-primary/25 transition-all duration-300 active:scale-95 xl:hidden ${
              chatOpen ? 'translate-y-4 scale-90 opacity-0 pointer-events-none' : 'translate-y-0 scale-100 opacity-100'
            }`}
            aria-label="Open repair chat"
          >
            <MessageCircle className="h-5 w-5" />
            {(record.messages?.length ?? 0) > 0 && (
              <span className="rounded-full bg-on-primary px-1.5 py-0.5 text-xs font-bold text-primary-text">
                {record.messages?.length}
              </span>
            )}
          </button>

          <div
            className={`fixed inset-0 z-50 bg-on-background/35 backdrop-blur-[2px] transition-opacity duration-300 xl:hidden ${
              chatOpen ? 'opacity-100' : 'pointer-events-none opacity-0'
            }`}
            onClick={() => setChatOpen(false)}
            aria-hidden="true"
          />

          <div
            className={`fixed inset-x-0 bottom-0 z-50 rounded-t-lg bg-surface transition-transform duration-300 ease-out xl:hidden ${
              chatOpen ? 'translate-y-0' : 'translate-y-full'
            }`}
            role="dialog"
            aria-modal="true"
            aria-label="Repair chat"
          >
            <div className="flex items-center justify-between border-b border-outline-variant px-4 py-3">
              <div>
                <p className="text-sm font-bold">{t('repairChat')}</p>
                <p className="text-xs text-on-surface-variant">{record.reference}</p>
              </div>
              <button
                type="button"
                onClick={() => setChatOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-md border border-outline-variant bg-surface transition-colors hover:border-primary"
                aria-label="Close repair chat"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <RepairChat
              booking={record}
              mode="customer"
              onBookingUpdate={setRecord}
              hideHeader
              className="h-[min(78svh,620px)] min-h-0 rounded-none border-0 shadow-none"
            />
          </div>
        </>
      )}
    </div>
  );
};
