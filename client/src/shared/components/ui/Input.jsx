import { Field } from './Field';

export function Input({ label, error, hint, required, className, inputClassName = '', ...props }) {
  return (
    <Field label={label} error={error} hint={hint} required={required} className={className}>
      {(id, descriptionId) => <input id={id} className={`input ${error ? 'input-error' : ''} ${inputClassName}`} aria-describedby={descriptionId} aria-invalid={Boolean(error)} required={required} {...props} />}
    </Field>
  );
}
