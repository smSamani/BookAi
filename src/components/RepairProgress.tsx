import React from 'react';
import { Check, X } from 'lucide-react';
import { canonicalTimeline, type StatusHistoryEntry } from '../api/client';

const fmt = (iso: string) =>
  new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

/**
 * RepairProgress — the customer-facing lifecycle view. Instead of dumping every
 * back-and-forth status change, it shows one row per canonical stage (done /
 * current / upcoming), so the timeline stays short and readable no matter how
 * many times staff stepped the repair around.
 */
export const RepairProgress: React.FC<{ history: StatusHistoryEntry[]; status: string }> = ({ history, status }) => {
  const cancelled = status === 'cancelled';
  const reached = new Set(history.map((h) => h.status));
  const cancelledAt = cancelled ? [...history].reverse().find((h) => h.status === 'cancelled')?.at : undefined;

  const stages = canonicalTimeline(history, status).map((s) => ({
    ...s,
    done: cancelled ? reached.has(s.status) : s.done,
    current: cancelled ? false : s.current,
  }));

  const rows: { key: string; label: string; at: string | null; state: 'done' | 'current' | 'upcoming' | 'cancelled' }[] =
    stages.map((s) => ({
      key: s.status,
      label: s.label,
      at: s.reachedAt,
      state: s.current ? 'current' : s.done ? 'done' : 'upcoming',
    }));

  if (cancelled) {
    rows.push({ key: 'cancelled', label: 'Rejected / cancelled', at: cancelledAt ?? null, state: 'cancelled' });
  }

  return (
    <ol className="flex flex-col">
      {rows.map((r, idx) => {
        const isLast = idx === rows.length - 1;
        const node =
          r.state === 'cancelled'
            ? 'bg-error text-on-error'
            : r.state === 'current'
              ? 'bg-primary text-on-primary ring-4 ring-primary/20'
              : r.state === 'done'
                ? 'bg-primary text-on-primary'
                : 'bg-surface border-2 border-outline-variant';
        const railDone = r.state === 'done';
        return (
          <li key={r.key} className="animate-slide-up-fade flex gap-3.5" style={{ animationDelay: `${idx * 45}ms` }}>
            <div className="flex flex-col items-center">
              <div className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition-all duration-300 ${r.state === 'current' ? 'pulse-success-ring' : ''} ${node}`}>
                {r.state === 'done' && <Check className="w-3.5 h-3.5" />}
                {r.state === 'current' && <span className="w-2 h-2 rounded-full bg-on-primary" />}
                {r.state === 'cancelled' && <X className="w-3.5 h-3.5" />}
              </div>
              {!isLast && <div className={`w-0.5 flex-1 min-h-[24px] transition-colors duration-500 ${railDone ? 'bg-primary/40' : 'bg-outline-variant'}`} />}
            </div>
            <div className={isLast ? 'pb-1' : 'pb-5'}>
              <p
                className={`text-sm font-semibold ${
                  r.state === 'upcoming' ? 'text-on-surface-variant/60' : r.state === 'cancelled' ? 'text-error' : 'text-on-background'
                }`}
              >
                {r.label}
              </p>
              {r.state === 'upcoming' ? (
                <p className="text-xs text-on-surface-variant/50 mt-0.5">Pending</p>
              ) : r.at ? (
                <p className="text-xs font-mono tabular-nums text-on-surface-variant mt-0.5">{fmt(r.at)}</p>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
};
