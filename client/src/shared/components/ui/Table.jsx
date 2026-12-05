export function Table({ columns, rows, empty = 'No records found.', rowKey = 'id', onRowClick, label = 'Records' }) {
  if (!rows?.length) return <div className="card px-6 py-10 text-center text-sm text-muted">{empty}</div>;
  return (
    <div className="card overflow-hidden">
      <div className="data-scroll" tabIndex={0} role="region" aria-label={`${label}; scroll horizontally to see all columns`}>
        <table className="table-base" aria-label={label}>
          <thead><tr>{columns.map((c) => <th key={c.key || c.label} scope="col" className={c.className}>{c.label}</th>)}</tr></thead>
          <tbody className="divide-y divide-black/5 bg-white">
            {rows.map((r) => (
              <tr key={r[rowKey]} tabIndex={onRowClick ? 0 : undefined} aria-label={onRowClick ? `Open ${r.reference_no || r[rowKey]}` : undefined}
                onKeyDown={onRowClick ? (e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onRowClick(r); } } : undefined}
                className={onRowClick ? 'cursor-pointer hover:bg-warm' : ''} onClick={onRowClick ? () => onRowClick(r) : undefined}>
                {columns.map((c) => <td key={c.key || c.label} className={c.className}>{c.render ? c.render(r) : r[c.key] ?? '—'}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
