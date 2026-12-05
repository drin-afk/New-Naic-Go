import { REPORT_STATUSES, formatDate, titleCase } from '@/shared/utils/format';

export function Timeline({ items }) {
  return (
    <ol className="relative space-y-5 border-l-2 border-maroon/15 pl-6">
      {items.map((h) => (
        <li key={h.id} className="relative">
          <span className={`absolute -left-[31px] top-1 h-3.5 w-3.5 rounded-full ring-4 ring-white ${h.is_internal ? 'bg-muted' : 'bg-brand'}`} />
          <p className="text-sm font-semibold">
            {h.to_status && h.from_status !== h.to_status ? `Status: ${REPORT_STATUSES[h.to_status]?.label || h.to_status}` : titleCase(h.action)}
            {h.is_internal ? <span className="ml-2 rounded bg-black/5 px-1.5 py-0.5 text-[10px] font-bold uppercase text-muted">Internal</span> : null}
          </p>
          {h.note && <p className="mt-0.5 whitespace-pre-line text-sm text-ink/80">{h.note}</p>}
          <p className="mt-0.5 text-xs text-muted">{h.actor || h.actor_name || 'System'} · {formatDate(h.created_at, true)}</p>
        </li>
      ))}
    </ol>
  );
}
