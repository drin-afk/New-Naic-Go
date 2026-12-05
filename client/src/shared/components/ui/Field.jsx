import { useId } from 'react';

export function Field({ label, error, hint, required, children, className = '' }) {
  const id = useId();
  const descriptionId = error || hint ? `${id}-message` : undefined;
  const child = typeof children === 'function' ? children(id, descriptionId) : children;
  return (
    <div className={className}>
      {label && <label htmlFor={id} className="label">{label}{required && <span className="text-accent"> *</span>}</label>}
      {child}
      {hint && !error && <p id={descriptionId} className="mt-1 text-sm text-muted">{hint}</p>}
      {error && <p id={descriptionId} className="mt-1 text-sm font-medium text-accent" role="alert">{error}</p>}
    </div>
  );
}
