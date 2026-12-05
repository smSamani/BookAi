import React, { useState } from 'react';
import { History } from 'lucide-react';
import { statusMeta, type StatusHistoryEntry } from '../../api/client';
import { StatusBadge } from '../ui';

const fmt = (iso: string) =>
  new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

/**
 * BookingTimeline — the staff activity log. Shown newest-first and capped so a
 * repair that was stepped back and forth many times doesn't flood the panel;
 * the rest is behind a "Show all" toggle (progressive disclosure).
 */
export const BookingTimeline: React.FC<{ history: StatusHistoryEntry[]; initial?: number }> = ({
  history,
  initial = 4,
}) => {
  const [showAll, setShowAll] = useState(false);

  if (!history?.length) {
    return (
      <div className="flex items-center gap-2 text-sm text-on-surface-variant">
        <History className="w-4 h-4" /> No activity yet.
      </div>
    );
  }

  const ordered = [...history].reverse(); // newest first
  const shown = showAll ? ordered : ordered.slice(0, initial);
  const hiddenCount = ordered.length - shown.length;

  return (
    <div className="flex flex-col gap-2">
      <ol className="flex flex-col gap-1.5">
        {shown.map((h, i) => (
          <li key={i} className="flex items-center gap-2.5 text-sm py-0.5">
            <StatusBadge tone={statusMeta(h.status).tone} label={statusMeta(h.status).label} />
            {h.note && <span className="text-on-surface-variant truncate">{h.note}</span>}
            <span className="ml-auto text-xs font-mono tabular-nums text-on-surface-variant whitespace-nowrap">
              {fmt(h.at)} · {h.actor}
            </span>
          </li>
        ))}
      </ol>
      {ordered.length > initial && (
        <button
          onClick={() => setShowAll((v) => !v)}
          className="self-start text-xs font-semibold text-primary-text cursor-pointer hover:underline"
        >
          {showAll ? 'Show less' : `Show all ${ordered.length} activities`}
          {!showAll && hiddenCount > 0 ? ` (+${hiddenCount})` : ''}
        </button>
      )}
    </div>
  );
};
