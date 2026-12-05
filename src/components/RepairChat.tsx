import React, { useMemo, useState } from 'react';
import { MessageCircle, Send, Wrench, UserRound, ShieldCheck, AlertTriangle } from 'lucide-react';
import { api, type BackendBooking, type RepairMessage } from '../api/client';
import { useLocale } from '../context/LocaleContext';
import { Button, SectionLabel } from './ui';

const fmtTime = (iso: string) =>
  new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

const roleLabel: Record<RepairMessage['role'], string> = {
  customer: 'Customer',
  technician: 'Technician',
  admin: 'Admin',
};

const roleIcon = (role: RepairMessage['role']) => {
  if (role === 'customer') return <UserRound className="w-3.5 h-3.5" />;
  if (role === 'admin') return <ShieldCheck className="w-3.5 h-3.5" />;
  return <Wrench className="w-3.5 h-3.5" />;
};

export const RepairChat: React.FC<{
  booking: BackendBooking;
  mode: 'customer' | 'staff';
  staffRole?: 'technician' | 'admin';
  onBookingUpdate: (booking: BackendBooking) => void;
  className?: string;
  hideHeader?: boolean;
}> = ({ booking, mode, staffRole = 'technician', onBookingUpdate, className = '', hideHeader = false }) => {
  const { t, language } = useLocale();
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const messages = booking.messages ?? [];

  const placeholder = useMemo(() => {
    if (mode === 'customer') return t('writeMessage');
    return t('writeReply');
  }, [mode, t]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = draft.trim();
    if (!body || busy) return;
    setBusy(true);
    setError(null);
    try {
      const result =
        mode === 'customer'
          ? await api.addCustomerMessage(booking.reference, { body, author: booking.customer?.name || 'Customer' })
          : await api.addStaffMessage(booking.reference, {
              body,
              role: staffRole,
              author: booking.assignedTechnician || (staffRole === 'admin' ? 'Admin' : 'Technician'),
            });
      onBookingUpdate(result.booking);
      setDraft('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send message.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={`flex min-h-[320px] flex-col overflow-hidden rounded-lg border border-outline-variant bg-surface shadow-xs ${className}`}>
      {!hideHeader && (
        <div className="flex items-center justify-between gap-3 border-b border-outline-variant bg-surface-container-low px-4 py-3">
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-md bg-primary-container text-primary-text">
              <MessageCircle className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold">{t('repairChat')}</h3>
              <p className="text-xs text-on-surface-variant">{messages.length ? `${messages.length} ${t('messages')}` : t('noMessagesYet')}</p>
            </div>
          </div>
          <SectionLabel>{mode === 'customer' ? t('customerLine') : t('customerSupport')}</SectionLabel>
        </div>
      )}

      <div className="flex-1 space-y-3 overflow-y-auto bg-surface-container-low/50 px-4 py-4">
        {messages.length === 0 ? (
          <div className="animate-fade-in rounded-lg border border-dashed border-outline-variant bg-surface p-4 text-sm text-on-surface-variant">
            {mode === 'customer'
              ? (language === 'tr' ? 'Detay eklemek, parça sormak veya teslimatı koordine etmek için mesaj gönder.' : 'Send a message if you need to add details, ask about parts, or coordinate delivery.')
              : (language === 'tr' ? 'Müşteri mesajları burada görünür. Kısa onarım güncellemeleri ve teslimat soruları için kullan.' : 'Customer messages will appear here. Use this space for short repair updates and delivery questions.')}
          </div>
        ) : (
          messages.map((message, index) => {
            const own =
              mode === 'customer'
                ? message.role === 'customer'
                : message.role === 'technician' || message.role === 'admin';
            return (
              <div
                key={message.id}
                className={`animate-slide-up-fade flex ${own ? 'justify-end' : 'justify-start'}`}
                style={{ animationDelay: `${Math.min(index, 8) * 35}ms` }}
              >
                <div
                  className={`max-w-[82%] rounded-lg px-3.5 py-3 shadow-xs ${
                    own
                      ? 'bg-primary text-on-primary'
                      : 'border border-outline-variant bg-surface text-on-background'
                  }`}
                >
                  <div className={`mb-1 flex items-center gap-1.5 text-[11px] font-semibold ${own ? 'text-on-primary/80' : 'text-on-surface-variant'}`}>
                    {roleIcon(message.role)}
                    <span>{message.author || roleLabel[message.role]}</span>
                    <span className="font-mono font-normal opacity-80">{fmtTime(message.at)}</span>
                  </div>
                  <p className="whitespace-pre-line text-sm leading-relaxed">{message.body}</p>
                </div>
              </div>
            );
          })
        )}
      </div>

      {error && (
        <div className="mx-4 mt-3 flex items-center gap-2 rounded-md bg-error-container px-3 py-2 text-xs font-semibold text-on-error-container">
          <AlertTriangle className="h-4 w-4 shrink-0" /> {error}
        </div>
      )}

      <form onSubmit={send} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 border-t border-outline-variant bg-surface p-3">
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={placeholder}
          rows={1}
          className="h-12 max-h-28 min-w-0 resize-none overflow-y-auto rounded-md border border-outline-variant bg-surface px-3 py-3 text-sm leading-5 outline-none transition-all placeholder:text-on-surface-variant focus:border-primary focus:ring-2 focus:ring-primary/30"
        />
        <Button type="submit" disabled={!draft.trim() || busy} className="h-12 min-w-24 self-end px-4 text-sm" aria-label={t('send')}>
          <Send className="h-4 w-4" />
          <span className="hidden sm:inline">{t('send')}</span>
        </Button>
      </form>
    </section>
  );
};
