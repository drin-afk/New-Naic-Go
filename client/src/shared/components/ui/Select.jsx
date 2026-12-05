import { Field } from './Field';

export function Select({ label, error, hint, required, className, children, ...props }) {
  return (
    <Field label={label} error={error} hint={hint} required={required} className={className}>
      {(id, descriptionId) => <select id={id} className={`input ${error ? 'input-error' : ''}`} aria-describedby={descriptionId} aria-invalid={Boolean(error)} required={required} {...props}>{children}</select>}
    </Field>
  );
}
