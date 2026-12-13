'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Icon } from './icons';

type Props = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> & {
  /** The field's label, repeated on the input so its name stays "Password" and not "Password Show password". */
  label: string;
};

/** A password box with an eye button to show or hide what has been typed. Hidden again when the form is sent. */
export function PasswordInput({ label, id, ...rest }: Props) {
  const [shown, setShown] = useState(false);
  const own = useId();
  const inputId = id ?? own;
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const form = input.current?.form;
    if (!form) return;
    const hide = () => setShown(false);
    form.addEventListener('submit', hide);
    return () => form.removeEventListener('submit', hide);
  }, []);

  return (
    <span className="password">
      <input
        {...rest}
        ref={input}
        id={inputId}
        type={shown ? 'text' : 'password'}
        aria-label={label}
        // Shown as plain text, phones would otherwise capitalise and "correct" it.
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
      />
      <button
        type="button"
        className="password-toggle"
        onClick={() => setShown((s) => !s)}
        aria-label={shown ? 'Hide password' : 'Show password'}
        aria-controls={inputId}
        title={shown ? 'Hide password' : 'Show password'}
      >
        <Icon name={shown ? 'eye-off' : 'eye'} size={18} />
      </button>
    </span>
  );
}
