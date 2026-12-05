import { Clock } from 'lucide-react';

import { Badge } from '@/shared/components/ui/Badge';
import { minutesLabel, timeAgo } from '@/shared/utils/format';

export function AvailabilitySummary({ availability, compact = false }) {
  if (!availability || !availability.vehicles?.length) {
    return <p className="text-xs text-muted">No driver availability reports yet (unreported).</p>;
  }
  const a = availability;
  return (
    <div className="text-xs">
      <div className="flex flex-wrap items-center gap-1.5">
        {a.available > 0 ? (
          <Badge tone="success">{a.available} reported available</Badge>
        ) : (
          <Badge tone="neutral">0 currently available</Badge>
        )}
        {a.temporarily_suspended > 0 && <Badge tone="warning">{a.temporarily_suspended} suspended</Badge>}
        {a.unavailable > 0 && <Badge tone="neutral">{a.unavailable} unavailable</Badge>}
        {a.outdated > 0 && <Badge tone="neutral" title={`Older than ${minutesLabel(a.fresh_window_minutes)}`}>{a.outdated} outdated report{a.outdated > 1 ? 's' : ''}</Badge>}
      </div>
      {!compact && (
        <p className="mt-1.5 flex items-center gap-1 text-muted">
          <Clock className="h-3 w-3" aria-hidden /> Latest driver report {timeAgo(a.latest_report_at)} · driver-reported, not GPS tracking
        </p>
      )}
    </div>
  );
}
