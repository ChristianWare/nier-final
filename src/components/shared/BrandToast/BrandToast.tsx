"use client";

import { useEffect, useState } from "react";
import { resolveValue, toast, type Toast } from "react-hot-toast";
import styles from "./BrandToast.module.css";

/**
 * A notice card, bottom right: slides in from the right, with a thin bar
 * along the top that shrinks until it slides back out. Hovering pauses it;
 * × closes it.
 *
 * "Booking added · Confirmation emailed": the part before " · " is the
 * headline and the rest the details.
 */
export default function BrandToast({ t }: { t: Toast }) {
  // One frame off to the right, then in; react-hot-toast keeps it on the
  // page a moment after it's dismissed, so it can slide back out.
  const [entered, setEntered] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() =>
      requestAnimationFrame(() => setEntered(true)),
    );
    return () => cancelAnimationFrame(frame);
  }, []);
  const state = !t.visible ? "out" : entered ? "in" : "enter";

  const message = resolveValue(t.message, t);
  let title: React.ReactNode = message;
  let detail: string | null = null;
  if (typeof message === "string" && message.includes(" · ")) {
    const [head, ...rest] = message.split(" · ");
    title = head;
    detail = rest.join(" · ");
  }

  const kind =
    t.type === "success" || t.type === "error" || t.type === "loading"
      ? t.type
      : "info";
  const timed = Number.isFinite(t.duration) && kind !== "loading";

  return (
    <div
      {...t.ariaProps}
      className={styles.toast}
      data-kind={kind}
      data-state={state}
      role={kind === "error" ? "alert" : "status"}
      aria-live={kind === "error" ? "assertive" : "polite"}
    >
      {timed ? (
        <span
          className={styles.bar}
          style={{ animationDuration: `${t.duration}ms` }}
          aria-hidden='true'
        />
      ) : null}
      <span className={styles.inner}>
        <span className={styles.icon} aria-hidden='true'>
          {kind === "success" ? (
            <svg viewBox='0 0 16 16'>
              <path d='M3.5 8.5l3 3 6-7' />
            </svg>
          ) : kind === "error" ? (
            "!"
          ) : kind === "loading" ? (
            <span className={styles.spinner} />
          ) : (
            "i"
          )}
        </span>
        <span className={styles.text}>
          <span className={styles.title}>{title}</span>
          {detail ? <span className={styles.detail}>{detail}</span> : null}
        </span>
        <button
          type='button'
          className={styles.close}
          onClick={() => toast.dismiss(t.id)}
          aria-label='Close'
        >
          <svg viewBox='0 0 16 16' aria-hidden='true'>
            <path d='M4 4l8 8M12 4l-8 8' />
          </svg>
        </button>
      </span>
    </div>
  );
}
