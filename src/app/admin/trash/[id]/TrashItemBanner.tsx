"use client";

// The yellow "in the Trash" banner on a trashed person's page, like a
// trashed booking's: restore them, or delete them for good. Both ask first.

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import toast from "react-hot-toast";
import styles from "../../bookings/[id]/TrashBanner/TrashBanner.module.css";
import Button from "@/components/shared/Button/Button";
import BulkConfirmModal from "@/components/admin/BulkConfirmModal/BulkConfirmModal";
import {
  deleteFromTrashForever,
  restoreFromTrash,
} from "../../../../../actions/admin/trash";

type Props = {
  itemId: string;
  /** "driver" or "user" */
  kindWord: string;
  name: string;
  deletedLabel: string;
  deletedBy: string | null;
  daysLeft: number;
  /** Where they live once restored. */
  restoredHref: string;
};

export default function TrashItemBanner({
  itemId,
  kindWord,
  name,
  deletedLabel,
  deletedBy,
  daysLeft,
  restoredHref,
}: Props) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [modal, setModal] = useState<"restore" | "forever" | null>(null);
  const Kind = kindWord.charAt(0).toUpperCase() + kindWord.slice(1);

  const fate =
    daysLeft === 0
      ? "They're due to be permanently deleted at the next nightly cleanup."
      : `They'll be permanently deleted in ${daysLeft} day${daysLeft === 1 ? "" : "s"} unless restored.`;

  async function run(action: "restore" | "forever") {
    if (pending) return;
    setPending(true);
    try {
      const res =
        action === "restore"
          ? await restoreFromTrash([`t:${itemId}`])
          : await deleteFromTrashForever([`t:${itemId}`]);
      for (const e of res.errors) toast.error(e);
      if (res.count === 0) {
        if (!res.errors.length) toast.error("Nothing changed. Try again.");
        return;
      }
      setModal(null);
      if (action === "restore") {
        toast.success(`${name} restored`);
        router.push(restoredHref);
      } else {
        toast.success(`${name} deleted for good`);
        router.push("/admin/trash");
      }
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <div className={styles.banner} role='status'>
        <div className={styles.text}>
          <div className={styles.title}>
            <span className={styles.icon} aria-hidden='true'>
              🗑️
            </span>
            This {kindWord} is in the Trash
          </div>
          <div className={styles.meta}>
            Moved to the Trash on {deletedLabel}
            {deletedBy ? ` by ${deletedBy}` : ""}. <br /> {fate}
          </div>
          <div className={styles.lock}>
            They can&rsquo;t sign in or be assigned rides while they&rsquo;re in
            the Trash. Restore them to bring everything back as it was.
          </div>
        </div>
        <div className={styles.actions}>
          <Button
            text={`Restore ${kindWord}`}
            btnType='blackReg'
            onClick={() => setModal("restore")}
            disabled={pending}
          />
          <Button
            text='Delete forever'
            btnType='redReg'
            onClick={() => setModal("forever")}
            disabled={pending}
          />
        </div>
        <Link href='/admin/trash' className={styles.backLink}>
          ← Back to Trash
        </Link>
      </div>

      <BulkConfirmModal
        open={modal === "restore"}
        onClose={() => setModal(null)}
        onConfirm={() => run("restore")}
        pending={pending}
        title={`Restore ${name}?`}
        body={`${Kind} ${name} comes back with the same sign-in, details and settings, and shows in your lists again.`}
        confirmLabel={`Restore ${kindWord}`}
        pendingLabel='Restoring...'
      />

      <BulkConfirmModal
        open={modal === "forever"}
        onClose={() => setModal(null)}
        onConfirm={() => run("forever")}
        pending={pending}
        irreversible
        title={`Permanently delete ${name}?`}
        body={
          <>
            You are about to permanently delete <strong>{name}</strong> and
            everything saved with them (sign-in, settings
            {kindWord === "driver" ? ", driver profile" : ""}).
          </>
        }
        subnote='This can’t be undone.'
        confirmLabel='Confirm delete'
        pendingLabel='Deleting...'
      />
    </>
  );
}
