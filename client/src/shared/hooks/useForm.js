import { useCallback, useEffect, useRef, useState } from 'react';

export function useForm(initial) {
  const [values, setValues] = useState(initial);
  const [errors, updateErrors] = useState({});
  const frame = useRef(null);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  const setErrors = useCallback((next) => {
    updateErrors(next);
    if (next && typeof next === 'object' && Object.values(next).some(Boolean)) {
      cancelAnimationFrame(frame.current);
      frame.current = requestAnimationFrame(() => {
        const scope = document.activeElement?.closest('form') || document.querySelector('[role="dialog"]') || document.querySelector('main');
        scope?.querySelector('[aria-invalid="true"]')?.focus();
      });
    }
  }, []);
  const set = (name) => (e) => {
    const v = e && e.target ? (e.target.type === 'checkbox' ? e.target.checked : e.target.value) : e;
    setValues((x) => ({ ...x, [name]: v }));
    if (errors[name]) updateErrors((x) => ({ ...x, [name]: undefined }));
  };
  return { values, setValues, errors, setErrors, set };
}
