"use client";

import styles from "./UserDetailPage.module.css";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import Modal from "@/components/shared/Modal/Modal";
import { deleteUser } from "../../../../../actions/admin/users/users/deleteUser";

export default function DeleteUserDangerZoneClient({
  userId,
  userName,
  userEmail,
  afterDeleteHref = "/admin/users",
}: {
  userId: string;
  userName: string | null;
  userEmail: string;
  /** Where to go once deleted (the driver page goes back to Drivers). */
  afterDeleteHref?: string;
}) {
  const router = useRouter();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [ack, setAck] = useState(false);
  const [isPending, startTransition] = useTransition();

  const canDelete = ack && confirmText.trim().toUpperCase() === "DELETE";

  function open() {
    setConfirmText("");
    setAck(false);
    setConfirmOpen(true);
  }

  function runDelete() {
    if (!canDelete || isPending) return;

    startTransition(async () => {
      const res = await deleteUser(userId);

      if (!res?.ok) {
        toast.error(res?.error ?? "Failed to delete user.");
        return;
      }

      toast.success("Moved to the Trash · Restore it within 30 days");
      setConfirmOpen(false);
      router.push(afterDeleteHref);
      router.refresh();
    });
  }

  const displayName = userName?.trim() || userEmail;

  return (
    <div className={`${styles.card} ${styles.dangerCard}`}>
      <div className={styles.dangerTop}>
        <div className='cardTitle h4'>Danger zone</div>
        <p className='subheading'>
          Moves this person to the <strong>Trash</strong>, with their profile,
          settings and sign-in links. Restore them from the Trash within 30
          days; after that they&apos;re deleted for good.
        </p>
        <p className='miniNote'>
          Note: Users with existing bookings or driver assignments cannot be
          deleted. You must first reassign or delete their bookings/assignments.
        </p>
      </div>

      <div className={styles.dangerActions}>
        <div className={styles.btnContainer}>
          <button type='button' className='dangerBtn' onClick={open}>
            Delete user
          </button>
        </div>
        <div className='emptySmall'>
          They can&apos;t sign in while they&apos;re in the Trash.
        </div>
      </div>

      <Modal isOpen={confirmOpen} onClose={() => setConfirmOpen(false)}>
        <div className={styles.modalContent}>
          <div className='cardTitle h5'>Delete this user?</div>

          <p className='paragraph'>
            <strong>{displayName}</strong> goes to the Trash. You can restore
            them from there within 30 days.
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

            <label className={styles.confirmCheckboxRow}>
              <input
                type='checkbox'
                checked={ack}
                onChange={(e) => setAck(e.target.checked)}
              />
              <span>I understand they can&apos;t sign in until restored.</span>
            </label>
          </div>

          <div className={styles.modalActions}>
            <button
              type='button'
              className='primaryBtn'
              onClick={() => setConfirmOpen(false)}
              disabled={isPending}
            >
              Cancel
            </button>

            <button
              type='button'
              className='dangerBtn'
              onClick={runDelete}
              disabled={isPending || !canDelete}
            >
              {isPending ? "Moving..." : "Move to Trash"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
