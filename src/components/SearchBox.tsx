import { useEffect, useId, useRef, useState } from 'react';
import type { SuggestItem } from '../server/search.ts';

interface Props {
  initialQuery: string;
  suggestUrl: string;
}

const inputClass =
  'h-11 w-full rounded-md border border-input bg-background px-4 text-base text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40';

const DEBOUNCE_MS = 150;

export function SearchBox({ initialQuery, suggestUrl }: Props) {
  const [query, setQuery] = useState(initialQuery);
  const [items, setItems] = useState<SuggestItem[]>([]);
  const [active, setActive] = useState(-1);
  const [open, setOpen] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const listId = useId();

  useEffect(() => () => window.clearTimeout(timer.current), []);

  function request(value: string): void {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      void (async () => {
        try {
          const response = await fetch(`${suggestUrl}?q=${encodeURIComponent(value)}`);
          if (!response.ok) throw new Error(String(response.status));
          const data: unknown = await response.json();
          const next = Array.isArray((data as { items?: unknown }).items)
            ? ((data as { items: SuggestItem[] }).items)
            : [];
          setItems(next);
          setOpen(next.length > 0);
          setActive(-1);
        } catch {
          setItems([]);
          setOpen(false);
          setActive(-1);
        }
      })();
    }, DEBOUNCE_MS);
  }

  function change(value: string): void {
    setQuery(value);
    if (value.trim() === '') {
      window.clearTimeout(timer.current);
      setItems([]);
      setOpen(false);
      setActive(-1);
      return;
    }
    request(value.trim());
  }

  function keydown(event: React.KeyboardEvent<HTMLInputElement>): void {
    if (event.key === 'Escape') {
      setOpen(false);
      setActive(-1);
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (items.length === 0) return;
      event.preventDefault();
      setOpen(true);
      setActive((current) => {
        const next = event.key === 'ArrowDown' ? current + 1 : current - 1;
        if (next < 0) return -1;
        return Math.min(next, items.length - 1);
      });
      return;
    }
    if (event.key === 'Enter') {
      const item = items[active];
      if (open && item) {
        event.preventDefault();
        window.location.href = item.href;
      }
    }
  }

  return (
    <form action="/search" method="get" role="search" className="relative w-full">
      <input
        className={inputClass}
        type="search"
        name="q"
        value={query}
        placeholder="Search terms…"
        aria-label="Search terms"
        autoComplete="off"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
        onChange={(event) => change(event.target.value)}
        onKeyDown={keydown}
        onBlur={() => window.setTimeout(() => setOpen(false), 120)}
      />
      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Search suggestions"
          className="absolute top-full left-0 z-20 mt-2 w-full list-none overflow-hidden rounded-lg border border-border bg-card p-0 shadow-lg"
        >
          {items.map((item, index) => (
            <li key={item.href} role="option" id={`${listId}-${index}`} aria-selected={index === active}>
              <a
                className={`block px-4 py-2 text-base no-underline hover:bg-accent ${
                  index === active ? 'bg-accent text-foreground' : 'text-foreground'
                }`}
                href={item.href}
              >
                {item.title}
              </a>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}
