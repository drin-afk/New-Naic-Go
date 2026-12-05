import { AlertTriangle } from 'lucide-react';

import { Badge } from '@/shared/components/ui/Badge';
import { DemoBadge } from '@/shared/components/ui/DemoBadge';
import { formatDate } from '@/shared/utils/format';

const CATEGORY_LABELS = {
  road_work: 'Road work',
  flooding: 'Flooding',
  accident: 'Traffic accident',
  event: 'Civic event',
  closure: 'Road closure',
  other: 'Advisory',
};

export function ObstructionNotice({ notice }) {
  const isExpired = notice.expires_at && new Date(notice.expires_at) <= new Date();
  return (
    <div className="rounded-2xl border border-warning/30 bg-warning-50 p-4">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning" aria-hidden />
        <div className="min-w-0 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-bold text-ink">{notice.title}</p>
            <Badge tone="success">Verified notice</Badge>
            {notice.category && <Badge tone="info">{CATEGORY_LABELS[notice.category] || notice.category}</Badge>}
            {(notice.resolution_status === 'resolved' || isExpired) && <Badge tone="neutral">{isExpired ? 'Expired' : 'Resolved'}</Badge>}
            <DemoBadge show={notice.is_demo} />
          </div>
          <p className="mt-1 text-ink/80">{notice.description}</p>
          <p className="mt-1 text-xs text-muted">
            Location: {notice.location_description} · Reported {formatDate(notice.reported_at, true)}
            {notice.starts_at ? ` · Starts ${formatDate(notice.starts_at, true)}` : ''}
            {notice.expires_at ? ` · Until ${formatDate(notice.expires_at, true)}` : ''}
          </p>
        </div>
      </div>
    </div>
  );
}

/**
 * Guests see a friendly prompt to sign in; the report context (route/terminal/vehicle) is preserved
 * in the redirect URL so they can continue after authenticating.
 */
