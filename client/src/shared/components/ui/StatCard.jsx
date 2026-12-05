import { Link } from 'react-router-dom';

export function StatCard({ label, value, icon: Icon, tone = 'maroon', hint, to }) {
  const tones = { maroon: 'bg-maroon-50 text-maroon', red: 'bg-brand-50 text-brand', green: 'bg-success-50 text-success', amber: 'bg-warning-50 text-warning-700' };
  const body = (
    <div className="card flex h-full items-start gap-3 p-4 transition hover:border-maroon/20">
      {Icon && <div className={`shrink-0 rounded-lg p-2 ${tones[tone]}`}><Icon className="h-5 w-5" aria-hidden /></div>}
      <div className="min-w-0">
        <p className="text-sm font-medium text-muted">{label}</p>
        <p className="mt-0.5 text-2xl font-extrabold text-ink">{value ?? '—'}</p>
        {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
      </div>
    </div>
  );
  return to ? <Link to={to} className="block rounded-xl">{body}</Link> : body;
}
