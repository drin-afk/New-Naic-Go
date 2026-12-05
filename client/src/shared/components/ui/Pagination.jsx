import { ChevronLeft, ChevronRight } from 'lucide-react';

export function Pagination({ meta, onPage }) {
  if (!meta || meta.totalPages <= 1) return null;
  return (
    <nav className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm" aria-label="Pagination">
      <p className="text-muted">Page {meta.page} of {meta.totalPages} · {meta.total} records</p>
      <div className="flex gap-2">
        <button className="btn-secondary btn-sm" disabled={meta.page <= 1} onClick={() => onPage(meta.page - 1)}><ChevronLeft className="h-4 w-4" /> Previous</button>
        <button className="btn-secondary btn-sm" disabled={meta.page >= meta.totalPages} onClick={() => onPage(meta.page + 1)}>Next <ChevronRight className="h-4 w-4" /></button>
      </div>
    </nav>
  );
}
