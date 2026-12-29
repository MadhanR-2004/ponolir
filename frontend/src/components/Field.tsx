import { type InputHTMLAttributes, type TextareaHTMLAttributes, useId } from 'react';
import { type Option, Select } from './Select';

interface Base {
  name: string;
  label: string;
  error?: string;
  hint?: string;
}
type Props = Base &
  (
    | ({ as?: 'input' } & InputHTMLAttributes<HTMLInputElement>)
    | ({ as: 'textarea' } & TextareaHTMLAttributes<HTMLTextAreaElement>)
    | { as: 'select'; options: Option[]; defaultValue?: string }
  );

/** A labelled box with its own error message, announced by screen readers. */
export function Field({ name, label, error, hint, as = 'input', ...rest }: Props) {
  const id = useId(); // two forms on one page can both ask for an email
  const Tag = (as === 'select' ? Select : as) as 'input';
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <Tag
        id={id}
        name={name}
        aria-invalid={!!error}
        aria-describedby={error || hint ? `${id}-note` : undefined}
        {...(rest as InputHTMLAttributes<HTMLInputElement>)}
      />
      {(error || hint) && (
        <span id={`${id}-note`} className={error ? 'wrong' : 'hint'}>
          {error ?? hint}
        </span>
      )}
    </div>
  );
}
