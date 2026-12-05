import { Badge } from './Badge';

import { FlaskConical } from 'lucide-react';

export function DemoBadge({ show = true }) {
  if (!show) return null;
  return (
    <Badge tone="warning" title="Demonstration record — not verified real-world information">
      <FlaskConical className="h-3 w-3" aria-hidden /> DEMO
    </Badge>
  );
}
