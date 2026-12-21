"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/shared/Button/Button";
import styles from "./TrashPage.module.css";

/** Search the Trash by name, email, code, address or booking number. Keeps
 *  the type filter; starts again on page 1. */
export default function TrashSearch({
  type,
  defaultValue,
}: {
  type: string;
  defaultValue: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [value, setValue] = useState(defaultValue);
  const [action, setAction] = useState<"search" | "clear" | null>(null);

  function go(q: string, act: "search" | "clear") {
    const usp = new URLSearchParams();
    if (type !== "all") usp.set("type", type);
    if (q.trim()) usp.set("q", q.trim());
    const qs = usp.toString();
    setAction(act);
    startTransition(() =>
      router.replace(`/admin/trash${qs ? `?${qs}` : ""}`, { scroll: false }),
    );
  }

  return (
    <form
      className={styles.searchRow}
      role='search'
      onSubmit={(e) => {
        e.preventDefault();
        go(value, "search");
      }}
    >
      <input
        className={`inputBorder ${styles.searchInput}`}
        type='search'
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder='Search name, email, code, address, booking #…'
        aria-label='Search the Trash'
        disabled={isPending}
      />
      <Button
        text={isPending && action === "search" ? "Searching…" : "Search"}
        btnType='blackReg'
        type='submit'
        disabled={isPending}
      />
      {defaultValue || value.trim() ? (
        <Button
          text={isPending && action === "clear" ? "Clearing…" : "Clear"}
          btnType='grayReg'
          type='button'
          onClick={() => {
            setValue("");
            go("", "clear");
          }}
          disabled={isPending}
        />
      ) : null}
    </form>
  );
}
