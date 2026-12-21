"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import BulkConfirmModal from "@/components/admin/BulkConfirmModal/BulkConfirmModal";
import {
  deleteFromTrashForever,
  restoreFromTrash,
} from "../../../../actions/admin/trash";
import styles from "./TrashPage.module.css";

export type TrashRow = {
  /** "b:<booking id>" or "t:<trash item id>" */
  key: string;
  kindLabel: string;
  title: string;
  detail: string | null;
  /** Bookings and people can be opened while in the Trash. */
  href: string | null;
  deletedLabel: string;
  deletedBy: string | null;
  /** "In 12 days", "Tonight", or "Kept: has a payment" */
  fate: string;
  fateTone: "neutral" | "warn" | "bad";
};

export default function TrashList({ rows }: { rows: TrashRow[] }) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [action, setAction] = useState<"restore" | "forever" | null>(null);
  const [pending, setPending] = useState(false);
  const [, startTransition] = useTransition();

  const visible = rows.filter((r) => !hidden.has(r.key));
  const allOn = visible.length > 0 && visible.every((r) => selected.has(r.key));
  const n = selected.size;
  const word = n === 1 ? "item" : "items";

  const toggle = (key: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  async function run() {
    if (!action || pending) return;
    const keys = [...selected];
    setPending(true);
    try {
      const res =
        action === "restore"
          ? await restoreFromTrash(keys)
          : await deleteFromTrashForever(keys);
      if (res.count > 0) {
        toast.success(
          action === "restore"
            ? `Restored ${res.count} ${res.count === 1 ? "item" : "items"}`
            : `Deleted ${res.count} ${res.count === 1 ? "item" : "items"} for good`,
        );
      }
      for (const e of res.errors) toast.error(e);
      // Rows that went through disappear now; the refresh confirms it.
      if (res.errors.length === 0) {
        setHidden((prev) => new Set([...prev, ...keys]));
      }
      setSelected(new Set());
      setAction(null);
      startTransition(() => router.refresh());
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      {n > 0 ? (
        <div className={styles.bar}>
          <span className={styles.barCount}>{n} selected</span>
          <button
            type='button'
            className={styles.barBtn}
            disabled={pending}
            onClick={() => setAction("restore")}
          >
            Restore
          </button>
          <button
            type='button'
            className={`${styles.barBtn} ${styles.barDanger}`}
            disabled={pending}
            onClick={() => setAction("forever")}
          >
            Delete forever
          </button>
          <button
            type='button'
            className={styles.barGhost}
            disabled={pending}
            onClick={() => setSelected(new Set())}
          >
            Clear
          </button>
        </div>
      ) : null}

      <div className={styles.tableCard}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th className={styles.thCheck}>
                <input
                  type='checkbox'
                  checked={allOn}
                  onChange={() =>
                    setSelected(
                      allOn ? new Set() : new Set(visible.map((r) => r.key)),
                    )
                  }
                  aria-label='Select everything on this page'
                />
              </th>
              <th className={styles.th}>Item</th>
              <th className={styles.th}>Type</th>
              <th className={styles.th}>Deleted</th>
              <th className={styles.th}>Deleted for good</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((r) => (
              <tr key={r.key} className={styles.tr}>
                <td className={styles.tdCheck}>
                  <input
                    type='checkbox'
                    checked={selected.has(r.key)}
                    onChange={() => toggle(r.key)}
                    aria-label={`Select ${r.title}`}
                  />
                </td>
                <td className={styles.td} data-label='Item'>
                  {r.href ? (
                    <Link href={r.href} className={styles.rowLink}>
                      {r.title}
                    </Link>
                  ) : (
                    <strong>{r.title}</strong>
                  )}
                  {r.detail ? <div className='miniNote'>{r.detail}</div> : null}
                </td>
                <td className={styles.td} data-label='Type'>
                  <span className='badge badge_neutral'>{r.kindLabel}</span>
                </td>
                <td className={styles.td} data-label='Deleted'>
                  {r.deletedLabel}
                  {r.deletedBy ? (
                    <div className='miniNote'>by {r.deletedBy}</div>
                  ) : null}
                </td>
                <td className={styles.td} data-label='Deleted for good'>
                  <span
                    className={`badge ${r.fateTone === "bad" ? "badge_bad" : r.fateTone === "warn" ? "badge_warn" : "badge_neutral"}`}
                  >
                    {r.fate}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <BulkConfirmModal
        open={action === "restore"}
        onClose={() => setAction(null)}
        onConfirm={run}
        pending={pending}
        title={`Restore ${n} ${word}?`}
        body='They go back where they were, with the same details and links.'
        confirmLabel='Restore'
        pendingLabel='Restoring...'
      />
      <BulkConfirmModal
        open={action === "forever"}
        onClose={() => setAction(null)}
        onConfirm={run}
        pending={pending}
        irreversible
        title={`Delete ${n} ${word} for good?`}
        body={
          <>
            You are about to permanently delete{" "}
            <strong>
              {n} {word}
            </strong>{" "}
            and everything saved with them.
          </>
        }
        subnote='This can’t be undone.'
        confirmLabel='Confirm delete'
        pendingLabel='Deleting...'
      />
    </>
  );
}
