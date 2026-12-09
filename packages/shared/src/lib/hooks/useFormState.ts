import { useCallback, useRef, useState, type ChangeEvent } from 'react';

/** Keys of T whose value is a string: the ones a text input / textarea can bind to. */
type StringKeys<T> = { [K in keyof T]-?: T[K] extends string ? K : never }[keyof T];

/**
 * One state object for a whole form, so a new field only needs a new key in `initial`
 * (no extra useState / setter per field).
 *
 *   const form = useFormState({ title: '', body: '', category: 'general' });
 *   <TextField {...form.bind('title')} />
 *   <SelectField value={form.values.category} onChange={(v) => form.setField('category', v)} />
 *   form.reset({ ...defaults, ...fromServer });   // e.g. when a dialog opens
 */
export function useFormState<T extends object>(initial: T) {
  const initialRef = useRef(initial);
  const [values, setValues] = useState<T>(initial);

  /** Set one field: a value, or an updater from the previous value (e.g. toggling a Set/array). */
  const setField = useCallback(<K extends keyof T>(key: K, value: T[K] | ((prev: T[K]) => T[K])) => {
    setValues((prev) => {
      const next = typeof value === 'function' ? (value as (p: T[K]) => T[K])(prev[key]) : value;
      return prev[key] === next ? prev : { ...prev, [key]: next };
    });
  }, []);

  /** Set several fields: a patch, or an updater from the previous form values. */
  const setFields = useCallback((patch: Partial<T> | ((prev: T) => Partial<T>)) => {
    setValues((prev) => ({ ...prev, ...(typeof patch === 'function' ? patch(prev) : patch) }));
  }, []);

  /** Back to `next`, or to the values the hook was first created with. */
  const reset = useCallback((next?: T) => {
    setValues(next ?? initialRef.current);
  }, []);

  /** `value` + `onChange` for a text input or textarea. */
  const bind = useCallback(
    <K extends StringKeys<T>>(key: K) => ({
      value: values[key] as string,
      onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setField(key, e.target.value as T[K]),
    }),
    [values, setField],
  );

  return { values, setField, setFields, reset, bind };
}
