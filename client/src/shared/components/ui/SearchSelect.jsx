import { useEffect, useId, useRef, useState } from 'react';
import { Field } from './Field';

// Native searchable suggestions retain keyboard and mobile browser support.
// The submitted value is always a selected record ID, never the typed label.
export function SearchSelect({ label, value, onChange, options = [], required, error, hint, className, disabled, placeholder = 'Type to search…' }) {
  const list = useId();
  const selected = options.find(o => String(o.value) === String(value));
  const [text, setText] = useState(selected?.label || '');
  const typing=useRef(false);
  const exact = options.find(option => option.label.toLowerCase() === text.toLowerCase());
  useEffect(() => { if(selected)setText(selected.label);else if(!typing.current)setText('');typing.current=false; }, [value, selected?.label]);
  // Options can arrive after a user types a complete label. Resolve it to the
  // real record ID without asking them to erase and re-enter the same text.
  useEffect(() => {
    if (!selected && (value === '' || value == null) && exact) onChange({ target:{ value:exact.value } });
  }, [value, selected, exact, onChange]);
  return <Field {...{ label, required, error, hint, className }}>{(id, descriptionId) => <>
    <input id={id} list={list} className={`input ${error ? 'input-error' : ''}`} value={text} disabled={disabled} required={required}
      aria-describedby={descriptionId} aria-invalid={Boolean(error)} placeholder={placeholder} autoComplete="off"
      onChange={event => { typing.current=true;setText(event.target.value); const match = options.find(o => o.label.toLowerCase() === event.target.value.toLowerCase()); onChange({ target:{ value:match?.value ?? '' } }); }} />
    <datalist id={list}>{options.map(o => <option key={o.value} value={o.label} />)}</datalist>
  </>}</Field>;
}
