import { Badge } from './Badge';

import { titleCase } from '@/shared/utils/format';

export function StatusBadge({ status }) {
  const map = { active: 'success', approved: 'success', verified: 'success', pending: 'warning', inactive: 'neutral', archived: 'neutral',
    suspended: 'danger', rejected: 'danger', resolved: 'success', correction_requested: 'accent' };
  return <Badge tone={map[status] || 'neutral'}>{titleCase(status)}</Badge>;
}
