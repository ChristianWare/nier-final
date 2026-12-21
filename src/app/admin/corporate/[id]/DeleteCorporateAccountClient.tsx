"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import styles from "./CorporateAccountDetailPage.module.css";
import Modal from "@/components/shared/Modal/Modal";
import { deleteCorporateAccount } from "../../../../../actions/corporate/corporateAdminActions";

/** Delete the account (into the Trash for 30 days). Only offered when it
 *  has no bookings, invoices or trips; otherwise it can only be closed. */
export default function DeleteCorporateAccountClient({
  accountId,
  accountName,
  blockedReason,
}: {
  accountId: string;
  accountName: string;
  /** Why it can't be deleted (it has bookings...), or null. */
  blockedReason: string | null;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const canDelete = confirmText.trim().toUpperCase() === "DELETE";

  function close() {
    setOpen(false);
    setConfirmText("");
  }

  function handleDelete() {
    startTransition(async () => {
      const res = await deleteCorporateAccount(accountId);
      if (!res.ok) {
        toast.error(res.error ?? "Couldn't delete the account.");
        return;
      }
      toast.success("Account moved to the Trash · Restore it within 30 days");
      close();
      router.push("/admin/corporate");
      router.refresh();
    });
  }

  return (
    <>
      <div className={`${styles.card} ${styles.dangerCard}`}>
        <div className={styles.dangerTop}>
          <div className='cardTitle h4'>Delete Account</div>
          <p className='subheading'>
            {blockedReason
              ? `${blockedReason} Close it instead (above) to keep its history.`
              : "Moves the account, its contacts and passenger list to the Trash. You can restore it from the Trash for 30 days."}
          </p>
        </div>
        <button
          type='button'
          className='dangerBtn'
          style={{ width: "fit-content" }}
          onClick={() => setOpen(true)}
          disabled={isPending || Boolean(blockedReason)}
        >
          Delete account
        </button>
      </div>

      <Modal isOpen={open} onClose={close}>
        <div className={styles.modalContent}>
          <div className='cardTitle h5'>Delete {accountName}?</div>
          <p className='paragraph'>
            The account, its contacts and passenger list go to the{" "}
            <strong>Trash</strong>. Restore them from there within 30 days;
            after that they&apos;re deleted for good. The contacts&apos; own
            sign-ins aren&apos;t deleted.
          </p>
          <div className={styles.confirmBlock}>
            <label className={styles.confirmLabel}>
              Type <strong>DELETE</strong> to confirm
            </label>
            <input
              className='inputBorder'
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder='Type DELETE'
              autoComplete='off'
            />
          </div>
          <div className={styles.modalActions}>
            <button
              type='button'
              className='primaryBtn'
              onClick={close}
              disabled={isPending}
            >
              Cancel
            </button>
            <button
              type='button'
              className='dangerBtn'
              onClick={handleDelete}
              disabled={isPending || !canDelete}
            >
              {isPending ? "Deleting..." : "Move to Trash"}
            </button>
          </div>
        </div>
      </Modal>
    </>
  );
}
