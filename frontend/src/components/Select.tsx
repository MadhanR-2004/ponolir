'use client';
import { type KeyboardEvent, useEffect, useId, useRef, useState } from 'react';

export interface Option {
  value: string;
  label: string;
}
interface Props {
  options: Option[];
  /** Give `value` with `onChange`, or `name` with `defaultValue` inside a form. */
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  name?: string;
  id?: string;
  className?: string;
  'aria-label'?: string;
  'aria-invalid'?: boolean;
  'aria-required'?: boolean;
  'aria-describedby'?: string;
}

/** Turns { gold: 'Gold' } into options. */
export const optionsOf = (names: Record<string, string>): Option[] =>
  Object.entries(names).map(([value, label]) => ({ value, label }));

const ROW = 44;
const MOST = 7.5 * ROW; // half a row shows that there is more below

/** A dropdown in the shop's own style. The browser's own list cannot be styled in every browser.
 *  It works with the arrow keys, Home, End, Enter, Escape and by typing the first letters. */
export function Select({ options, value, defaultValue = '', onChange, name, id, className = '', ...aria }: Props) {
  const [own, setOwn] = useState(defaultValue);
  const [active, setActive] = useState(-1); // the highlighted row; -1 = closed
  const [place, setPlace] = useState({});
  const top = useRef(0); // where the button was when the list opened
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const typed = useRef({ text: '', at: 0 });
  const listId = useId();
  const chosen = value ?? own;
  const open = active >= 0;
  const close = () => setActive(-1);

  function show() {
    const box = button.current!.getBoundingClientRect();
    top.current = box.top;
    const height = Math.min(options.length * ROW + 2, MOST);
    const below = innerHeight - box.bottom - 12;
    const up = below < height && box.top > below;
    setPlace({
      left: box.left,
      minWidth: box.width,
      maxWidth: innerWidth - box.left - 8,
      maxHeight: Math.min(MOST, (up ? box.top : below + 12) - 12),
      ...(up ? { bottom: innerHeight - box.top + 4 } : { top: box.bottom + 4 }),
    });
    setActive(Math.max(0, options.findIndex((o) => o.value === chosen)));
  }

  function choose(option: Option | undefined) {
    close();
    if (!option || option.value === chosen) return;
    setOwn(option.value);
    onChange?.(option.value);
  }

  function byLetters(key: string) {
    const now = Date.now();
    const text = (now - typed.current.at < 700 ? typed.current.text : '') + key.toLowerCase();
    typed.current = { text, at: now };
    return options.findIndex((o) => o.label.toLowerCase().startsWith(text));
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === 'Tab' || e.ctrlKey || e.metaKey) return;
    const last = options.length - 1;
    const steps: Record<string, number> = {
      ArrowDown: Math.min(active + 1, last),
      ArrowUp: Math.max(active - 1, 0),
      Home: 0,
      End: last,
    };
    const typing = e.key.length === 1 && e.key !== ' ';
    if (!open) {
      if (!typing && !['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) return;
      show();
    }
    if (typing) {
      const found = byLetters(e.key);
      if (found >= 0) setActive(found);
    } else if (open && e.key in steps) setActive(steps[e.key]);
    else if (open && (e.key === 'Enter' || e.key === ' ')) choose(options[active]);
    else if (open && e.key === 'Escape') close();
    e.preventDefault();
  }

  // The list stays where it opened, so it closes when the page behind it moves.
  useEffect(() => {
    if (!open) return;
    const moved = () => Math.abs(button.current!.getBoundingClientRect().top - top.current) > 4 && close();
    addEventListener('scroll', moved, true);
    addEventListener('resize', close);
    return () => {
      removeEventListener('scroll', moved, true);
      removeEventListener('resize', close);
    };
  }, [open]);

  useEffect(() => {
    const row = list.current?.children[active] as HTMLElement | undefined;
    if (!row || !list.current) return;
    const { scrollTop, clientHeight } = list.current;
    if (row.offsetTop < scrollTop) list.current.scrollTop = row.offsetTop;
    else if (row.offsetTop + row.offsetHeight > scrollTop + clientHeight)
      list.current.scrollTop = row.offsetTop + row.offsetHeight - clientHeight;
  }, [active]);

  return (
    <div className="select">
      {name && <input type="hidden" name={name} value={chosen} />}
      <button
        ref={button}
        type="button"
        id={id}
        className={className}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open ? `${listId}-${active}` : undefined}
        {...aria}
        onClick={(e) => {
          e.currentTarget.focus(); // Safari does not focus a clicked button
          if (open) close();
          else show();
        }}
        onKeyDown={onKeyDown}
        onKeyUp={(e) => e.key === ' ' && e.preventDefault()}
        onBlur={close}
      >
        <span>{options.find((o) => o.value === chosen)?.label}</span>
        <svg width="12" height="7" viewBox="0 0 12 7" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
          <path d="m1 1 5 5 5-5" />
        </svg>
      </button>
      {open && (
        <ul ref={list} id={listId} role="listbox" style={place} onMouseDown={(e) => e.preventDefault()}>
          {options.map((o, i) => (
            <li
              key={o.value}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={o.value === chosen}
              className={i === active ? 'active' : undefined}
              onMouseMove={(e) => (e.movementX || e.movementY) && i !== active && setActive(i)}
              onClick={() => choose(o)}
            >
              {o.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
