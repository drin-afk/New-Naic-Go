import { Badge } from './Badge';

import { AVAILABILITY, titleCase } from '@/shared/utils/format';

export function AvailabilityBadge({ status, fresh = true, operationalState }) {
  if (!fresh) return <Badge tone="neutral" title="This driver report is older than the freshness window">Outdated report</Badge>;
  const a = operationalState && status!=='temporarily_suspended' ? {label:({available:'Available at Terminal',waiting:'Available at Terminal',arrived:'Available at Terminal',on_trip:'On Trip',returning:'Returning to Terminal',end_shift:'Unavailable'})[operationalState] || titleCase(operationalState),tone:status==='available'?'success':'neutral'} : AVAILABILITY[status] || { label: titleCase(status), tone: 'neutral' };
  return <Badge tone={a.tone}>{a.label}</Badge>;
}
