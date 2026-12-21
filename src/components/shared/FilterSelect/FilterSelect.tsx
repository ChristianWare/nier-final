"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import styles from "./FilterSelect.module.css";

export type FilterOption<T extends string> = {
  value: T;
  label: string;
  /** Shown after the label, e.g. how many rows it leaves. */
  count?: number;
};

/**
 * A compact filter: a button showing "Label  Current ⌄" that opens a menu
 * of choices. Stands in for a row of filter tabs. The menu is fixed to the
 * screen, so a card that clips its contents doesn't cut it off.
 * Keyboard: Enter/Space/↓ opens, ↑/↓ move, Enter picks, Esc closes.
 */
export default function FilterSelect<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: FilterOption<T>[];
  onChange: (value: T) => void;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [pos, setPos] = useState<{ top: number; left: number; minW: number }>({
    top: 0,
    left: 0,
    minW: 0,
  });
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLUListElement>(null);
  const id = useId();

  const current = options.find((o) => o.value === value) ?? options[0];
  const text = (o: FilterOption<T>) =>
    o.count == null ? o.label : `${o.label} (${o.count})`;

  // Under the button, kept on screen.
  const place = useCallback(() => {
    const btn = btnRef.current;
    if (!btn) return;
    const r = btn.getBoundingClientRect();
    const menuW = menuRef.current?.offsetWidth ?? r.width;
    const menuH = menuRef.current?.offsetHeight ?? 0;
    const left = Math.max(8, Math.min(r.left, window.innerWidth - menuW - 8));
    const below = r.bottom + 6;
    const top =
      below + menuH > window.innerHeight - 8 && r.top - menuH - 6 > 8
        ? r.top - menuH - 6
        : below;
    setPos({ top, left, minW: r.width });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    place();
    // Again once the menu has its size.
    const frame = requestAnimationFrame(place);
    return () => cancelAnimationFrame(frame);
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (btnRef.current?.contains(t) || menuRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onMove = () => place();
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("scroll", onMove, true);
    window.addEventListener("resize", onMove);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("scroll", onMove, true);
      window.removeEventListener("resize", onMove);
    };
  }, [open, place]);

  const openMenu = () => {
    setActive(
      Math.max(
        0,
        options.findIndex((o) => o.value === value),
      ),
    );
    setOpen(true);
  };

  const pick = (v: T) => {
    onChange(v);
    setOpen(false);
    btnRef.current?.focus();
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
        e.preventDefault();
        openMenu();
      }
      return;
    }
    if (e.key === "Escape" || e.key === "Tab") {
      if (e.key === "Escape") e.preventDefault();
      setOpen(false);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(options.length - 1, a + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === "Home") {
      e.preventDefault();
      setActive(0);
    } else if (e.key === "End") {
      e.preventDefault();
      setActive(options.length - 1);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      pick(options[active].value);
    }
  };

  return (
    <div className={styles.wrap}>
      <button
        ref={btnRef}
        type='button'
        className={styles.button}
        data-open={open || undefined}
        aria-haspopup='listbox'
        aria-expanded={open}
        aria-controls={open ? `${id}-menu` : undefined}
        aria-activedescendant={open ? `${id}-${active}` : undefined}
        onClick={() => (open ? setOpen(false) : openMenu())}
        onKeyDown={onKey}
      >
        <span className={styles.label}>{label}</span>
        <span className={styles.value}>{text(current)}</span>
        <svg className={styles.chevron} viewBox='0 0 16 16' aria-hidden='true'>
          <path d='M4 6l4 4 4-4' />
        </svg>
      </button>

      {open ? (
        <ul
          ref={menuRef}
          id={`${id}-menu`}
          role='listbox'
          aria-label={label}
          className={styles.menu}
          style={{ top: pos.top, left: pos.left, minWidth: pos.minW }}
          data-lenis-prevent
        >
          {options.map((o, i) => {
            const selected = o.value === value;
            return (
              <li
                key={o.value}
                id={`${id}-${i}`}
                role='option'
                aria-selected={selected}
                className={styles.option}
                data-active={i === active || undefined}
                onPointerEnter={() => setActive(i)}
                onClick={() => pick(o.value)}
              >
                <span className={styles.optionLabel}>{o.label}</span>
                {o.count != null ? (
                  <span className={styles.count}>{o.count}</span>
                ) : null}
                <svg
                  className={styles.tick}
                  viewBox='0 0 16 16'
                  aria-hidden='true'
                >
                  <path d='M3.5 8.5l3 3 6-7' />
                </svg>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
