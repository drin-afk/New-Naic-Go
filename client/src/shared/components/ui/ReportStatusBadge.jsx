import { Badge } from './Badge';

import { REPORT_STATUSES, titleCase } from '@/shared/utils/format';

export function ReportStatusBadge({ status }) {
  const s = REPORT_STATUSES[status] || { label: titleCase(status), tone: 'neutral' };
  return <Badge tone={s.tone}>{s.label}</Badge>;
}
