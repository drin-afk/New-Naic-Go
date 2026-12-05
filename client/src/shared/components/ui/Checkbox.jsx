import { useId } from 'react';

export function Checkbox({ label, error, ...props }) {
  const errorId = useId();
  return (
    <div>
      <label className="flex cursor-pointer items-start gap-2.5 text-sm">
        <input type="checkbox" className="mt-0.5 h-4 w-4 rounded border-black/20 text-brand focus:ring-brand" aria-invalid={Boolean(error)} aria-describedby={error ? errorId : undefined} {...props} />
        <span>{label}</span>
      </label>
      {error && <p id={errorId} className="mt-1 text-sm font-medium text-accent" role="alert">{error}</p>}
    </div>
  );
}
