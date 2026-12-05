import { AlertTriangle } from 'lucide-react';

export function ErrorState({ error, onRetry }) {
  return (
    <div className="card flex flex-col items-center border-accent/20 px-6 py-10 text-center" role="alert">
      <div className="mb-3 rounded-2xl bg-accent-50 p-3 text-accent"><AlertTriangle className="h-7 w-7" aria-hidden /></div>
      <h3 className="text-lg">We couldn&apos;t load this information</h3>
      <p className="mt-1 max-w-md text-sm text-muted">{error?.message || 'Please try again.'}</p>
      {onRetry && <button className="btn-secondary mt-5" onClick={onRetry}>Try again</button>}
    </div>
  );
}
