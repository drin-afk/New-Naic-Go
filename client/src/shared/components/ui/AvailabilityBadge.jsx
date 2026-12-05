import { Badge } from './Badge';

import { AVAILABILITY, titleCase } from '@/shared/utils/format';

export function AvailabilityBadge({ status, fresh = true }) {
  if (!fresh) return <Badge tone="neutral" title="This driver report is older than the freshness window">Outdated report</Badge>;
  const a = AVAILABILITY[status] || { label: titleCase(status), tone: 'neutral' };
  return <Badge tone={a.tone}>{a.label}</Badge>;
}
