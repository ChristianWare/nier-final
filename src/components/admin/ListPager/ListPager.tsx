"use client";

// Pages for a list that's already loaded (the dashboard tabs): Prev, "Page 2
// of 5 · 48 rides", Next. Changing page brings the top of the list back
// into view.

import { useRef, useState } from "react";
import styles from "./ListPager.module.css";

/** One page of `list`. Back to page 1 when `resetKey` changes (a filter). */
export function usePaged<T>(list: T[], resetKey: string, perPage = 10) {
  const [page, setPage] = useState(1);
  const [key, setKey] = useState(resetKey);
  if (key !== resetKey) {
    setKey(resetKey);
    setPage(1);
  }
  const pages = Math.max(1, Math.ceil(list.length / perPage));
  const current = Math.min(page, pages);
  return {
    rows: list.slice((current - 1) * perPage, current * perPage),
    page: current,
    pages,
    total: list.length,
    setPage,
  };
}

export default function ListPager({
  page,
  pages,
  total,
  noun,
  onPage,
  label,
}: {
  page: number;
  pages: number;
  total: number;
  /** "rides", "bookings"… */
  noun: string;
  onPage: (page: number) => void;
  label: string;
}) {
  const ref = useRef<HTMLElement>(null);
  if (pages <= 1) return null;

  const go = (n: number) => {
    onPage(n);
    // The list's top, below the fixed site header.
    const top = ref.current
      ?.closest("[role=tabpanel], section")
      ?.getBoundingClientRect().top;
    if (top != null && top < 0) {
      window.scrollBy({ top: top - 110, behavior: "smooth" });
    }
  };

  return (
    <nav ref={ref} className={styles.pager} aria-label={label}>
      <button
        type='button'
        className='tab'
        disabled={page <= 1}
        onClick={() => go(page - 1)}
      >
        Prev
      </button>
      <span className='miniNote'>
        Page {page} of {pages} · {total} {noun}
      </span>
      <button
        type='button'
        className='tab'
        disabled={page >= pages}
        onClick={() => go(page + 1)}
      >
        Next
      </button>
    </nav>
  );
}
