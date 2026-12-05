import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  RefreshCw, Check, X, UserPlus, ChevronDown, AlertTriangle,
  Inbox, Clock, Phone, Mail, Smartphone, History, MessageCircle,
  Bot, Map, SlidersHorizontal, ClipboardList, ClipboardCheck, CheckCircle2, Banknote, Activity,
} from 'lucide-react';
import {
  api, statusMeta, serviceLabel, deviceLabel,
  type BackendBooking, type AdminOverviewResponse,
} from '../../api/client';
import { useLocale } from '../../context/LocaleContext';
import { Button, Card, StatusBadge, SectionLabel, StateBlock, Skeleton } from '../ui';
import { StatusControl } from './StatusControl';
import { BookingTimeline } from './BookingTimeline';
import { RepairChat } from '../RepairChat';
import { AdminControlPanel } from './AdminControlPanel';

type Filter = 'pending' | 'active' | 'all' | 'closed';
type AdminSection = 'operations' | 'ai' | 'coverage' | 'pricing';

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'pending', label: 'Pending review' },
  { id: 'active', label: 'Active' },
  { id: 'all', label: 'All' },
  { id: 'closed', label: 'Closed' },
];

const ADMIN_SECTIONS: {
  id: AdminSection;
  label: string;
  sub: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'operations', label: 'Queue', sub: 'Approvals', icon: ClipboardList },
  { id: 'ai', label: 'AI', sub: 'Tokens & models', icon: Bot },
  { id: 'coverage', label: 'Service map', sub: 'Areas & capacity', icon: Map },
  { id: 'pricing', label: 'Pricing', sub: 'Devices & ranges', icon: SlidersHorizontal },
];

export const AdminPanel: React.FC = () => {
  const { currency, usdTryRate, formatAmount, language, t } = useLocale();
  const [section, setSection] = useState<AdminSection>('operations');
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [bookings, setBookings] = useState<BackendBooking[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('pending');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [ov, list] = await Promise.all([api.adminOverview(), api.listStaffBookings()]);
      setOverview(ov);
      setBookings(list.items);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load.');
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    const startedAt = Date.now();
    try {
      await load();
      const elapsed = Date.now() - startedAt;
      if (elapsed < 650) {
        await new Promise((resolve) => setTimeout(resolve, 650 - elapsed));
      }
    } finally {
      setRefreshing(false);
    }
  };

  const replaceBooking = (b: BackendBooking) =>
    setBookings((prev) => (prev ? prev.map((x) => (x.reference === b.reference ? b : x)) : prev));

  const act = async (fn: () => Promise<BackendBooking>, ref: string) => {
    setBusy(ref);
    try {
      const updated = await fn();
      replaceBooking(updated);
      const ov = await api.adminOverview();
      setOverview(ov);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Action failed.');
    } finally {
      setBusy(null);
    }
  };

  const filtered = useMemo(() => {
    if (!bookings) return [];
    switch (filter) {
      case 'pending': return bookings.filter((b) => b.status === 'submitted');
      case 'active': return bookings.filter((b) => !['submitted', 'completed', 'cancelled'].includes(b.status));
      case 'closed': return bookings.filter((b) => ['completed', 'cancelled'].includes(b.status));
      default: return bookings;
    }
  }, [bookings, filter]);

  const metricCards = overview
    ? [
        { label: language === 'tr' ? 'Onay bekleyen' : 'Pending review', value: String(overview.metrics.pendingApproval), icon: ClipboardCheck },
        { label: language === 'tr' ? 'Aktif onarımlar' : 'Active repairs', value: String(overview.metrics.active), icon: Activity },
        { label: language === 'tr' ? 'Tamamlanan' : 'Completed', value: String(overview.metrics.completed), icon: CheckCircle2 },
        {
          label: language === 'tr' ? 'Pipeline değeri' : 'Pipeline value',
          value: currency === overview.metrics.currency
            ? formatAmount(overview.metrics.pipelineValue, currency)
            : overview.metrics.currency === 'TRY'
              ? formatAmount(overview.metrics.pipelineValue / usdTryRate, 'USD')
              : formatAmount(overview.metrics.pipelineValue * usdTryRate, 'TRY'),
          icon: Banknote,
        },
      ]
    : [];

  const formatEstimate = (amount: number, sourceCurrency = 'TRY') => {
    if (currency === sourceCurrency) return formatAmount(amount, currency);
    if (sourceCurrency === 'TRY') return formatAmount(amount / usdTryRate, 'USD');
    return formatAmount(amount * usdTryRate, 'TRY');
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="animate-slide-up-fade flex items-center justify-between gap-3">
        <div>
          <SectionLabel>{t('operations')}</SectionLabel>
          <h2 className="mt-1 text-2xl font-display font-bold">{language === 'tr' ? 'Onaylar ve genel görünüm' : 'Approvals & overview'}</h2>
          <p className="text-sm text-on-surface-variant">{language === 'tr' ? 'Yeni randevuları incele, işleri ata ve müşterileri güncel tut.' : 'Review new bookings, assign work, and keep customers updated.'}</p>
        </div>
        <button
          onClick={handleRefresh}
          disabled={refreshing}
          aria-busy={refreshing}
          className={`group relative inline-flex h-10 items-center gap-1.5 overflow-hidden rounded-md border px-3 text-sm font-semibold transition-all cursor-pointer active:scale-[0.98] disabled:cursor-wait ${
            refreshing
              ? 'border-primary bg-primary-container text-primary-text shadow-[0_0_0_4px_rgba(0,166,90,0.14)]'
              : 'border-outline-variant bg-surface hover:border-primary hover:text-primary-text hover:shadow-sm'
          }`}
        >
          {refreshing && <span className="pointer-events-none absolute inset-0 bg-primary/5" />}
          <RefreshCw className={`relative z-10 h-4 w-4 shrink-0 ${refreshing ? 'animate-spin' : ''}`} />
          <span className="relative z-10 whitespace-nowrap">
            {refreshing ? (language === 'tr' ? 'Yenileniyor' : 'Refreshing') : (language === 'tr' ? 'Yenile' : 'Refresh')}
          </span>
        </button>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-lg bg-error-container text-on-error-container px-4 py-3 text-sm">
          <AlertTriangle className="w-5 h-5 shrink-0" /> {error}
        </div>
      )}

      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {ADMIN_SECTIONS.map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setSection(item.id)}
              className={`flex items-center gap-3 rounded-lg border p-3 text-left transition-all cursor-pointer ${
                active
                  ? 'border-primary bg-primary-container text-primary-text shadow-xs'
                  : 'border-outline-variant bg-surface hover:border-primary'
              }`}
            >
              <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md ${active ? 'bg-primary text-on-primary' : 'bg-surface-container text-on-surface-variant'}`}>
                <Icon className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-on-background">{item.label}</p>
                <p className="truncate text-xs text-on-surface-variant">{item.sub}</p>
              </div>
            </button>
          );
        })}
      </div>

      {section !== 'operations' ? (
        <AdminControlPanel section={section} />
      ) : (
        <>
      {/* Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {!overview
          ? [0, 1, 2, 3].map((i) => <Card key={i} className="p-5 h-[92px]"><Skeleton className="h-full w-full" /></Card>)
          : metricCards.map((m, index) => (
              <Card
                key={m.label}
                className="animate-slide-up-fade flex min-h-[104px] items-center gap-4 p-4 border-outline-variant/90 bg-surface transition-all hover:-translate-y-0.5 hover:border-outline hover:shadow-sm"
                style={{ animationDelay: `${index * 45}ms` }}
              >
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-surface-container text-on-surface-variant">
                  <m.icon className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <span className="block truncate text-sm font-medium text-on-surface-variant">{m.label}</span>
                  <span className="mt-1 block truncate text-2xl font-display font-bold text-on-background">{m.value}</span>
                </div>
              </Card>
            ))}
      </div>

      {/* Filters */}
      <div className="flex gap-2 overflow-x-auto no-scrollbar">
        {FILTERS.map((f) => {
          const count = bookings
            ? f.id === 'pending' ? bookings.filter((b) => b.status === 'submitted').length
            : f.id === 'active' ? bookings.filter((b) => !['submitted', 'completed', 'cancelled'].includes(b.status)).length
            : f.id === 'closed' ? bookings.filter((b) => ['completed', 'cancelled'].includes(b.status)).length
            : bookings.length
            : 0;
          return (
            <button
              key={f.id}
              onClick={() => setFilter(f.id)}
              className={`h-9 px-4 rounded-full text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer border ${
                filter === f.id ? 'bg-primary text-on-primary border-primary' : 'bg-surface text-on-surface-variant border-outline-variant hover:border-primary'
              }`}
            >
              {f.label} {bookings ? `(${count})` : ''}
            </button>
          );
        })}
      </div>

      {/* List */}
      {!bookings && !error && (
        <div className="flex flex-col gap-3">
          {[0, 1, 2].map((i) => <Card key={i} className="p-5"><Skeleton className="h-16 w-full" /></Card>)}
        </div>
      )}

      {bookings && filtered.length === 0 && (
        <Card><StateBlock icon={<Inbox className="w-6 h-6" />} title={language === 'tr' ? 'Burada talep yok' : 'No requests here'} description={language === 'tr' ? 'Şu anda bu filtreyle eşleşen kayıt yok.' : 'Nothing matches this filter right now.'} /></Card>
      )}

      {bookings && filtered.length > 0 && (
        <div className="flex flex-col gap-3">
          {filtered.map((b) => {
            const meta = statusMeta(b.status);
            const isOpen = expanded === b.reference;
            const isBusy = busy === b.reference;
            return (
                <Card key={b.reference} className="animate-slide-up-fade overflow-hidden transition-all hover:border-primary/50 hover:shadow-sm">
                  {/* Summary row */}
                  <div className="p-5 grid gap-4 lg:grid-cols-[1fr_auto]">
                    <div className="flex items-start gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-md bg-surface-container flex items-center justify-center shrink-0">
                      <Smartphone className="w-5 h-5 text-on-surface-variant" />
                    </div>
                    <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold">{deviceLabel(b.device.brand, b.device.model)}</span>
                      <StatusBadge tone={meta.tone} label={meta.label} />
                    </div>
                    <p className="text-sm text-on-surface-variant mt-0.5">
                      {b.customer?.name} · <span className="font-mono text-xs">{b.reference}</span>
                    </p>
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {b.issues.map((i) => (
                        <span key={i.id} className="text-xs bg-surface-container text-on-surface-variant border border-outline-variant px-2 py-0.5 rounded-full">{i.name}</span>
                      ))}
                    </div>
                  </div>
                    </div>
                  <div className="flex flex-col items-stretch gap-2 lg:items-end shrink-0">
                    <span className="text-right font-display text-lg font-bold">{formatEstimate(b.estimate.minPrice, b.estimate.currency)}–{formatEstimate(b.estimate.maxPrice, b.estimate.currency)}</span>
                    {(b.messages?.length ?? 0) > 0 && (
                      <span className="inline-flex items-center justify-end gap-1.5 text-xs font-semibold text-primary-text">
                        <MessageCircle className="w-3.5 h-3.5" /> {b.messages?.length} {t('messages')}
                      </span>
                    )}
                    {b.status === 'submitted' ? (
                      <div className="flex gap-2">
                        <Button size="sm" disabled={isBusy} onClick={() => act(() => api.updateStatus(b.reference, { status: 'confirmed', note: 'Approved by admin', actor: 'admin' }).then((r) => r.booking), b.reference)}>
                          <Check className="w-4 h-4" /> {language === 'tr' ? 'Onayla' : 'Approve'}
                        </Button>
                        <Button size="sm" variant="outline" disabled={isBusy} onClick={() => act(() => api.updateStatus(b.reference, { status: 'cancelled', note: 'Rejected by admin', actor: 'admin' }).then((r) => r.booking), b.reference)} className="!text-error hover:!border-error">
                          <X className="w-4 h-4" /> {language === 'tr' ? 'Reddet' : 'Reject'}
                        </Button>
                      </div>
                    ) : (
                      <button onClick={() => setExpanded(isOpen ? null : b.reference)} className="inline-flex items-center justify-end gap-1 text-sm font-semibold text-primary-text cursor-pointer">
                        {language === 'tr' ? 'Yönet' : 'Manage'} <ChevronDown className={`w-4 h-4 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                      </button>
                    )}
                  </div>
                </div>

                {/* Toggle for submitted rows too */}
                {b.status === 'submitted' && (
                  <div className="px-5 pb-4 -mt-1">
                    <button
                      onClick={() => setExpanded(isOpen ? null : b.reference)}
                      className="inline-flex h-9 items-center gap-1 rounded-md border border-outline-variant bg-surface px-3 text-sm font-semibold text-primary-text transition-all hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer"
                    >
                      {language === 'tr' ? 'Detaylar' : 'Details'} <ChevronDown className={`w-4 h-4 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                    </button>
                  </div>
                )}

                {isOpen && <ManagePanel booking={b} busy={isBusy} onAction={act} onBookingUpdate={replaceBooking} />}
              </Card>
            );
          })}
        </div>
      )}
        </>
      )}
    </div>
  );
};

// -------------------- Manage panel (status / assign / history) --------------------
const ManagePanel: React.FC<{
  booking: BackendBooking;
  busy: boolean;
  onAction: (fn: () => Promise<BackendBooking>, ref: string) => Promise<void>;
  onBookingUpdate: (booking: BackendBooking) => void;
}> = ({ booking, busy, onAction, onBookingUpdate }) => {
  const { language, t } = useLocale();
  const [tech, setTech] = useState(booking.assignedTechnician ?? '');
  const [showLog, setShowLog] = useState(false);

  return (
    <div className="animate-fade-in border-t border-outline-variant bg-surface-container-low p-5">
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex flex-col gap-5">
          <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
            <div className="rounded-lg border border-outline-variant bg-surface p-4">
              <SectionLabel>{t('customer')}</SectionLabel>
              <div className="mt-2 flex flex-col gap-1.5">
                {booking.customer?.phone && <span className="flex items-center gap-2"><Phone className="w-3.5 h-3.5 text-on-surface-variant" /> {booking.customer.phone}</span>}
                {booking.customer?.email && <span className="flex items-center gap-2 break-all"><Mail className="w-3.5 h-3.5 text-on-surface-variant" /> {booking.customer.email}</span>}
              </div>
            </div>
            <div className="rounded-lg border border-outline-variant bg-surface p-4">
              <SectionLabel>{t('service')}</SectionLabel>
              <div className="mt-2 flex flex-col gap-1.5">
                <span>{serviceLabel(booking.serviceMethod)}{booking.serviceArea?.province ? ` · ${booking.serviceArea.province}` : ''}</span>
                {booking.appointment?.date && <span className="flex items-center gap-2 text-on-surface-variant"><Clock className="w-3.5 h-3.5" /> {booking.appointment.date} · {booking.appointment.slot}</span>}
              </div>
            </div>
          </div>

          {booking.intake?.description && (
            <div className="rounded-lg border border-outline-variant bg-surface p-4">
              <SectionLabel>{language === 'tr' ? 'Bildirilen arıza' : 'Reported issue'}</SectionLabel>
              <p className="mt-2 text-sm whitespace-pre-line">{booking.intake.description}</p>
            </div>
          )}

          <div className="rounded-lg border border-outline-variant bg-surface p-4">
            <StatusControl
              status={booking.status}
              busy={busy}
              onChange={(status, note) => onAction(() => api.updateStatus(booking.reference, { status, note, actor: 'admin' }).then((r) => r.booking), booking.reference)}
            />
          </div>

          <div className="rounded-lg border border-outline-variant bg-surface p-4">
            <SectionLabel>{language === 'tr' ? 'Teknisyen ata' : 'Assign technician'}</SectionLabel>
            <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_auto]">
              <input
                value={tech}
                onChange={(e) => setTech(e.target.value)}
                placeholder={language === 'tr' ? 'Teknisyen adı' : 'Technician name'}
                className="h-10 rounded-md border border-outline-variant bg-surface px-3 text-sm outline-none transition-all focus:border-primary focus:ring-2 focus:ring-primary/30"
              />
              <Button size="sm" variant="secondary" disabled={busy} onClick={() => onAction(() => api.assign(booking.reference, { technician: tech || null, actor: 'admin' }).then((r) => r.booking), booking.reference)}>
                <UserPlus className="w-4 h-4" /> {tech ? (language === 'tr' ? 'Ata' : 'Assign') : (language === 'tr' ? 'Atamayı kaldır' : 'Unassign')}
              </Button>
            </div>
          </div>
        </div>

        <RepairChat booking={booking} mode="staff" staffRole="admin" onBookingUpdate={onBookingUpdate} />
      </div>

      {/* Activity log — collapsed by default so a long history doesn't flood the panel */}
      <div className="mt-5 border-t border-outline-variant pt-4">
        <button
          onClick={() => setShowLog((v) => !v)}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary-text cursor-pointer"
        >
          <History className="w-4 h-4" />
          {showLog ? (language === 'tr' ? 'Aktivite kaydını gizle' : 'Hide activity log') : `${language === 'tr' ? 'Aktivite kaydı' : 'Activity log'} (${booking.statusHistory.length})`}
          <ChevronDown className={`w-4 h-4 transition-transform ${showLog ? 'rotate-180' : ''}`} />
        </button>
        {showLog && <div className="mt-3"><BookingTimeline history={booking.statusHistory} /></div>}
      </div>
    </div>
  );
};
