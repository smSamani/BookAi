import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronDown, Clock, MapPin, Smartphone, Inbox, AlertTriangle, RefreshCw,
  Wrench, History, MessageCircle, Phone, Mail,
} from 'lucide-react';
import {
  api, statusMeta, serviceLabel, deviceLabel,
  type BackendBooking,
} from '../../api/client';
import { useLocale } from '../../context/LocaleContext';
import { Button, Card, StatusBadge, StateBlock, Skeleton, SectionLabel } from '../ui';
import { StatusControl } from './StatusControl';
import { BookingTimeline } from './BookingTimeline';
import { RepairChat } from '../RepairChat';

type Filter = 'active' | 'mine' | 'closed' | 'all';

export const TechnicianPanel: React.FC = () => {
  const { language, currency, usdTryRate, formatAmount, t } = useLocale();
  const [jobs, setJobs] = useState<BackendBooking[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('active');
  const [busy, setBusy] = useState<string | null>(null);
  const [openHistory, setOpenHistory] = useState<string | null>(null);
  const [openJob, setOpenJob] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const list = await api.listStaffBookings();
      setJobs(list.items);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load jobs.');
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const changeStatus = async (b: BackendBooking, status: string, note: string) => {
    setBusy(b.reference);
    try {
      const res = await api.updateStatus(b.reference, {
        status,
        note: note || `Set to ${statusMeta(status).label}`,
        actor: 'technician',
      });
      setJobs((prev) => (prev ? prev.map((x) => (x.reference === b.reference ? res.booking : x)) : prev));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Update failed.');
    } finally {
      setBusy(null);
    }
  };

  const replaceJob = (booking: BackendBooking) =>
    setJobs((prev) => (prev ? prev.map((job) => (job.reference === booking.reference ? booking : job)) : prev));

  const filtered = useMemo(() => {
    if (!jobs) return [];
    if (filter === 'active') return jobs.filter((j) => !['submitted', 'completed', 'cancelled'].includes(j.status));
    if (filter === 'mine') return jobs.filter((j) => j.assignedTechnician);
    if (filter === 'closed') return jobs.filter((j) => ['completed', 'cancelled'].includes(j.status));
    return jobs;
  }, [jobs, filter]);

  const filters: { id: Filter; label: string }[] = [
    { id: 'active', label: language === 'tr' ? 'Devam eden' : 'In progress' },
    { id: 'mine', label: language === 'tr' ? 'Atananlar' : 'Assigned' },
    { id: 'closed', label: language === 'tr' ? 'Kapalı' : 'Closed' },
    { id: 'all', label: language === 'tr' ? 'Tümü' : 'All' },
  ];
  const formatEstimate = (amount: number, sourceCurrency = 'TRY') => {
    if (currency === sourceCurrency) return formatAmount(amount, currency);
    if (sourceCurrency === 'TRY') return formatAmount(amount / usdTryRate, 'USD');
    return formatAmount(amount * usdTryRate, 'TRY');
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="animate-slide-up-fade flex items-center justify-between gap-3">
        <div>
          <SectionLabel>{language === 'tr' ? 'Teknisyen çalışma alanı' : 'Technician workspace'}</SectionLabel>
          <h2 className="mt-1 text-2xl font-display font-bold">{language === 'tr' ? 'Onarım kuyruğu' : 'Repair queue'}</h2>
          <p className="text-sm text-on-surface-variant">{language === 'tr' ? 'Bir işi aç, durumunu güncelle ve müşteriye yanıt ver.' : 'Open one job at a time, update its lifecycle, and reply to the customer.'}</p>
        </div>
        <button onClick={load} className="inline-flex items-center gap-1.5 h-10 px-3 rounded-md border border-outline-variant bg-surface hover:border-primary hover:text-primary-text text-sm font-semibold cursor-pointer transition-all">
          <RefreshCw className="w-4 h-4" /> {language === 'tr' ? 'Yenile' : 'Refresh'}
        </button>
      </div>

      <div className="flex gap-2 overflow-x-auto no-scrollbar">
        {filters.map((f) => (
          <button
            key={f.id}
            onClick={() => setFilter(f.id)}
            className={`h-9 px-4 rounded-full text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer border ${
              filter === f.id ? 'bg-primary text-on-primary border-primary' : 'bg-surface text-on-surface-variant border-outline-variant hover:border-primary'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {error && (
        <Card><StateBlock tone="error" icon={<AlertTriangle className="w-6 h-6" />} title={language === 'tr' ? 'İşler yüklenemedi' : "Couldn't load jobs"} description={error} action={<Button variant="outline" onClick={load}>{language === 'tr' ? 'Tekrar dene' : 'Retry'}</Button>} /></Card>
      )}

      {!jobs && !error && (
        <div className="flex flex-col gap-3">
          {[0, 1, 2].map((i) => <Card key={i} className="p-5"><Skeleton className="h-16 w-full" /></Card>)}
        </div>
      )}

      {jobs && filtered.length === 0 && (
        <Card><StateBlock icon={<Inbox className="w-6 h-6" />} title={language === 'tr' ? 'Bu görünümde iş yok' : 'No jobs in this view'} description={language === 'tr' ? 'Şu anda bu filtreyle eşleşen onarım yok.' : 'There are no repairs matching this filter right now.'} /></Card>
      )}

      {jobs && filtered.length > 0 && (
        <div className="flex flex-col gap-3">
          {filtered.map((job) => {
            const meta = statusMeta(job.status);
            const isBusy = busy === job.reference;
            const historyOpen = openHistory === job.reference;
            return (
              <Card key={job.reference} className="animate-slide-up-fade overflow-hidden transition-all hover:border-primary/50 hover:shadow-sm">
                <div className="grid gap-4 p-5 lg:grid-cols-[1fr_auto]">
                  <div className="min-w-0">
                    <div className="flex items-start gap-3">
                      <div className="w-11 h-11 rounded-md bg-surface-container flex items-center justify-center shrink-0">
                        <Smartphone className="w-5 h-5 text-on-surface-variant" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold">{deviceLabel(job.device.brand, job.device.model)}</p>
                          <StatusBadge tone={meta.tone} label={meta.label} />
                        </div>
                        <p className="text-sm text-on-surface-variant">{job.customer?.name}</p>
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {job.issues.map((i) => (
                        <span key={i.id} className="text-xs bg-surface-container text-on-surface-variant border border-outline-variant px-2 py-0.5 rounded-full">{i.name}</span>
                      ))}
                    </div>

                    {job.intake?.description && (
                      <p className="mt-3 line-clamp-2 rounded-md bg-surface-container-low p-3 text-sm text-on-surface-variant">{job.intake.description}</p>
                    )}
                  </div>

                  <div className="flex flex-col items-stretch gap-2 lg:items-end">
                    <span className="font-display text-lg font-bold">{formatEstimate(job.estimate.minPrice, job.estimate.currency)}–{formatEstimate(job.estimate.maxPrice, job.estimate.currency)}</span>
                    <span className="font-mono text-xs text-on-surface-variant">{job.reference}</span>
                    {(job.messages?.length ?? 0) > 0 && (
                      <span className="inline-flex items-center justify-end gap-1.5 text-xs font-semibold text-primary-text">
                        <MessageCircle className="w-3.5 h-3.5" /> {job.messages?.length} {t('messages')}
                      </span>
                    )}
                    <Button
                      size="sm"
                      variant={openJob === job.reference ? 'secondary' : 'outline'}
                      onClick={() => setOpenJob(openJob === job.reference ? null : job.reference)}
                      className="justify-center"
                    >
                      {openJob === job.reference ? (language === 'tr' ? 'Alanı kapat' : 'Close workspace') : (language === 'tr' ? 'Alanı aç' : 'Open workspace')}
                      <ChevronDown className={`w-4 h-4 transition-transform ${openJob === job.reference ? 'rotate-180' : ''}`} />
                    </Button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-outline-variant px-5 py-3 text-sm text-on-surface-variant">
                  {job.appointment?.date && <span className="flex items-center gap-1.5"><Clock className="w-3.5 h-3.5" /> {job.appointment.date}</span>}
                  <span className="flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5" /> {job.serviceArea?.province ?? serviceLabel(job.serviceMethod)}</span>
                  {job.assignedTechnician && <span className="flex items-center gap-1.5"><Wrench className="w-3.5 h-3.5" /> {job.assignedTechnician}</span>}
                </div>

                {openJob === job.reference && (
                  <div className="animate-fade-in border-t border-outline-variant bg-surface-container-low p-5">
                    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
                      <div className="flex flex-col gap-4">
                        {job.customer && (
                          <div className="rounded-lg border border-outline-variant bg-surface p-4">
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div>
                                <SectionLabel>{language === 'tr' ? 'Müşteri iletişimi' : 'Customer contact'}</SectionLabel>
                                <p className="mt-1 font-semibold">{job.customer.name}</p>
                              </div>
                              <span className="rounded-full bg-primary-container px-2.5 py-1 text-xs font-semibold text-primary-text">
                                {language === 'tr' ? 'Teknisyene görünür' : 'Visible to technician'}
                              </span>
                            </div>
                            <div className="mt-3 grid gap-2 sm:grid-cols-2">
                              {job.customer.phone && (
                                <a
                                  href={`tel:${job.customer.phone}`}
                                  className="flex min-w-0 items-center gap-2 rounded-md border border-outline-variant bg-surface-container-low px-3 py-2 text-sm font-semibold text-on-background transition-colors hover:border-primary hover:text-primary-text"
                                >
                                  <Phone className="h-4 w-4 shrink-0 text-on-surface-variant" />
                                  <span className="truncate">{job.customer.phone}</span>
                                </a>
                              )}
                              {job.customer.email && (
                                <a
                                  href={`mailto:${job.customer.email}`}
                                  className="flex min-w-0 items-center gap-2 rounded-md border border-outline-variant bg-surface-container-low px-3 py-2 text-sm font-semibold text-on-background transition-colors hover:border-primary hover:text-primary-text"
                                >
                                  <Mail className="h-4 w-4 shrink-0 text-on-surface-variant" />
                                  <span className="truncate">{job.customer.email}</span>
                                </a>
                              )}
                            </div>
                          </div>
                        )}

                        {job.status === 'submitted' ? (
                          <div className="rounded-lg border border-outline-variant bg-surface p-4">
                            <SectionLabel>{language === 'tr' ? 'Yönetici onayı bekleniyor' : 'Awaiting admin approval'}</SectionLabel>
                            <p className="mt-1 text-sm text-on-surface-variant">{language === 'tr' ? 'Onaydan sonra durum kontrolleri açılır.' : 'This job will unlock status controls after approval.'}</p>
                          </div>
                        ) : (
                          <div className="rounded-lg border border-outline-variant bg-surface p-4">
                            <StatusControl
                              status={job.status}
                              busy={isBusy}
                              onChange={(status, note) => changeStatus(job, status, note)}
                            />
                          </div>
                        )}

                        <div className="rounded-lg border border-outline-variant bg-surface p-4">
                          <button
                            onClick={() => setOpenHistory(historyOpen ? null : job.reference)}
                            className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary-text cursor-pointer"
                          >
                            <History className="w-4 h-4" /> {historyOpen ? (language === 'tr' ? 'Geçmişi gizle' : 'Hide history') : `${language === 'tr' ? 'Aktivite kaydı' : 'Activity log'} (${job.statusHistory.length})`}
                            <ChevronDown className={`w-4 h-4 transition-transform ${historyOpen ? 'rotate-180' : ''}`} />
                          </button>
                          {historyOpen && <div className="mt-3"><BookingTimeline history={job.statusHistory} /></div>}
                        </div>
                      </div>

                      <RepairChat booking={job} mode="staff" staffRole="technician" onBookingUpdate={replaceJob} />
                    </div>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
};
