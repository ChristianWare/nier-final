/* eslint-disable @typescript-eslint/no-unused-vars */
"use client";

import styles from "./EditAirportPage.module.css";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import Modal from "@/components/shared/Modal/Modal";

export default function DeleteAirportClient({
  airportId,
  airportName,
  onDelete,
}: {
  airportId: string;
  airportName: string;
  onDelete: () => Promise<{ ok?: boolean; error?: string }>;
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
      const res = await onDelete();

      if (!res?.ok) {
        toast.error(res?.error ?? "Failed to delete airport.");
        return;
      }

      toast.success("Airport moved to the Trash · Restore it within 30 days");
      setConfirmOpen(false);
      router.push("/admin/airports");
      router.refresh();
    });
  }

  return (
    <>
      <div className={`${styles.section} ${styles.dangerSection}`}>
        <div className={styles.sectionHeader}>
          <h2 className='h4'>Danger Zone</h2>
          <p className='miniNote'>Remove this airport</p>
        </div>
        <div className={styles.dangerCard}>
          <div className={styles.dangerTop}>
            <div className='emptyTitle'>Delete Airport</div>
            <p className='miniNote'>
              Moves <strong>{airportName}</strong> to the Trash and out of the
              service dropdowns. You can restore it from the Trash within 30
              days.
            </p>
          </div>
          <div className={styles.btnContainer}>
            <button type='button' className='dangerBtn' onClick={open}>
              Delete airport
            </button>
          </div>
        </div>
      </div>

      <Modal
        isOpen={confirmOpen}
        onClose={() => {
          if (isPending) return;
          setConfirmOpen(false);
        }}
      >
        <div className={styles.modalContent}>
          <div className='cardTitle h5'>Delete this airport?</div>

          <p className='paragraph'>
            <strong>{airportName}</strong> goes to the <strong>Trash</strong>{" "}
            and out of the admin lists and service dropdowns. Restoring it puts
            it back on the same services.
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
              <span>I understand it leaves the service dropdowns.</span>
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
    </>
  );
}
