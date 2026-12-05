import React, { useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, CornerDownRight, XCircle } from 'lucide-react';
import { WORKFLOW_ORDER, BOOKING_STATUS_META, statusMeta } from '../../api/client';
import { useLocale } from '../../context/LocaleContext';
import { Button, SectionLabel, StatusBadge } from '../ui';

/**
 * StatusControl — a bidirectional repair-status control shared by the admin and
 * technician dashboard panels. The backend accepts any allowed status, so this
 * lets staff step the repair forward AND backward, or jump straight to any
 * status (including cancellation), with an optional note recorded to history.
 */

const ALL_STATUSES = [...WORKFLOW_ORDER, 'cancelled'];

interface StatusControlProps {
  status: string;
  busy: boolean;
  /** Perform the update — the parent owns the API call + state refresh. */
  onChange: (nextStatus: string, note: string) => void;
}

export const StatusControl: React.FC<StatusControlProps> = ({ status, busy, onChange }) => {
  const { language } = useLocale();
  const [note, setNote] = useState('');
  const [jumpOpen, setJumpOpen] = useState(false);

  const index = WORKFLOW_ORDER.indexOf(status);
  const prev = index > 0 ? WORKFLOW_ORDER[index - 1] : null;
  const next = index !== -1 && index < WORKFLOW_ORDER.length - 1 ? WORKFLOW_ORDER[index + 1] : null;
  const isCancelled = status === 'cancelled';
  const statusLabel = (value: string) => {
    const english = BOOKING_STATUS_META[value]?.label ?? value;
    if (language !== 'tr') return english;
    const tr: Record<string, string> = {
      submitted: 'İnceleme bekliyor',
      confirmed: 'Onaylandı',
      assigned: 'Atandı',
      collected: 'Teslim alındı',
      diagnosing: 'Teşhis ediliyor',
      awaiting_parts: 'Parça bekleniyor',
      repairing: 'Onarımda',
      quality_check: 'Kalite kontrol',
      ready: 'Hazır',
      out_for_delivery: 'Teslimata çıktı',
      completed: 'Tamamlandı',
      cancelled: 'İptal edildi',
    };
    return tr[value] ?? english;
  };

  const submit = (target: string) => {
    if (!target || target === status) return;
    onChange(target, note.trim());
    setNote('');
    setJumpOpen(false);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <SectionLabel>{language === 'tr' ? 'Onarım durumu' : 'Repair status'}</SectionLabel>
          <p className="mt-1 text-sm text-on-surface-variant">{language === 'tr' ? 'İşi adım adım ilerlet veya gerektiğinde doğrudan duruma geç.' : 'Move the job one clear step at a time, or jump when needed.'}</p>
        </div>
        <StatusBadge tone={statusMeta(status).tone} label={statusLabel(status)} />
      </div>

      <div className="rounded-lg border border-outline-variant bg-surface p-3">
        <div className="grid grid-cols-11 gap-1.5">
          {WORKFLOW_ORDER.map((s, i) => {
            const reached = index !== -1 && i <= index;
            const current = i === index;
            return (
              <button
                key={s}
                type="button"
                disabled={busy}
                onClick={() => submit(s)}
                title={statusLabel(s)}
                className={`group h-8 rounded-md transition-all cursor-pointer disabled:cursor-not-allowed ${
                  current
                    ? 'bg-primary shadow-sm'
                    : reached
                      ? 'bg-primary/35 hover:bg-primary/50'
                      : 'bg-surface-container-high hover:bg-primary/20'
                }`}
              >
                <span className={`mx-auto block h-1.5 w-1.5 rounded-full ${current ? 'bg-on-primary' : reached ? 'bg-primary-text' : 'bg-on-surface-variant/40'}`} />
              </button>
            );
          })}
        </div>
        <div className="mt-2 flex items-center justify-between text-[11px] text-on-surface-variant">
          <span>{language === 'tr' ? 'Alındı' : 'Received'}</span>
          <span>{language === 'tr' ? 'Tamamlandı' : 'Completed'}</span>
        </div>
      </div>

      <input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder={language === 'tr' ? 'Bir sonraki durum değişikliğine kaydedilecek isteğe bağlı not' : 'Optional note saved with the next status change'}
        className="h-10 rounded-md border border-outline-variant bg-surface px-3 text-sm outline-none transition-all focus:border-primary focus:ring-2 focus:ring-primary/30"
      />

      <div className="grid grid-cols-1 gap-2 lg:grid-cols-[auto_1fr_auto]">
        <Button
          size="sm"
          variant="outline"
          disabled={busy || !prev}
          onClick={() => prev && submit(prev)}
          className="justify-center"
        >
          <ChevronLeft className="w-4 h-4" /> {prev ? statusLabel(prev) : (language === 'tr' ? 'Geri' : 'Back')}
        </Button>
        <Button
          size="sm"
          disabled={busy || !next}
          onClick={() => next && submit(next)}
          className="justify-center"
        >
          <CornerDownRight className="w-4 h-4" />
          {next ? `${language === 'tr' ? 'İlerle:' : 'Advance to'} ${statusLabel(next)}` : (language === 'tr' ? 'Sonraki adım yok' : 'No next step')}
          <ChevronRight className="w-4 h-4" />
        </Button>
        <div className="flex gap-2">
          <div
            className="relative min-w-36 flex-1"
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setJumpOpen(false);
            }}
          >
            <button
              type="button"
              disabled={busy}
              onClick={() => setJumpOpen((open) => !open)}
              className={`flex h-9 w-full items-center justify-between gap-2 rounded-md border bg-surface pl-3 pr-2.5 text-left text-sm outline-none transition-all disabled:cursor-not-allowed disabled:opacity-50 ${
                jumpOpen ? 'border-primary ring-2 ring-primary/20' : 'border-outline-variant hover:border-outline'
              }`}
              aria-expanded={jumpOpen}
            >
              <span className="truncate text-on-background">{language === 'tr' ? 'Duruma git...' : 'Jump to...'}</span>
              <ChevronDown className={`h-4 w-4 shrink-0 text-on-surface-variant transition-transform ${jumpOpen ? 'rotate-180' : ''}`} />
            </button>
            {jumpOpen && (
              <div className="absolute right-0 top-[calc(100%+6px)] z-50 w-64 max-w-[min(16rem,calc(100vw-2rem))] overflow-hidden rounded-md border border-outline-variant bg-surface p-1 shadow-lg">
                <div className="max-h-72 overflow-y-auto">
                  {ALL_STATUSES.filter((s) => s !== status).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => submit(s)}
                      className="flex w-full items-center justify-between gap-3 rounded-md px-3 py-2 text-left text-sm text-on-background transition-colors hover:bg-surface-container-low cursor-pointer"
                    >
                      <span className="truncate">{statusLabel(s)}</span>
                      {WORKFLOW_ORDER.includes(s) && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary/60" />}
                      {s === 'cancelled' && <XCircle className="h-3.5 w-3.5 shrink-0 text-error" />}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {!isCancelled && (
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => submit('cancelled')}
              className="!text-error hover:!border-error"
              aria-label={language === 'tr' ? 'Onarımı iptal et' : 'Cancel repair'}
            >
              <XCircle className="w-4 h-4" />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
};
