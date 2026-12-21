"use client";

// The Danger zone at the bottom of a service's page: moves the service to
// the Trash, after the admin confirms in a modal.

import styles from "./DeleteServiceCard.module.css";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import Modal from "@/components/shared/Modal/Modal";

type ActionResult = { success?: string; error?: string };

export default function DeleteServiceCard({
  serviceName,
  onDelete,
}: {
  serviceName: string;
  onDelete: () => Promise<ActionResult>;
}) {
  const router = useRouter();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  function runDelete() {
    startTransition(async () => {
      const res = await onDelete();
      if (res?.error) {
        toast.error(res.error);
        return;
      }
      toast.success("Service moved to the Trash · Restore it within 30 days");
      setConfirmOpen(false);
      router.push("/admin/services");
      router.refresh();
    });
  }

  return (
    <>
      <div className={styles.row}>
        <p className='miniNote'>
          Moves this service to the Trash (restore it within 30 days). A service
          with bookings can only be turned off.
        </p>
        <button
          type='button'
          className='dangerBtn'
          onClick={() => setConfirmOpen(true)}
          disabled={isPending}
        >
          Delete service
        </button>
      </div>

      <Modal
        isOpen={confirmOpen}
        onClose={() => {
          if (isPending) return;
          setConfirmOpen(false);
        }}
      >
        <div className={styles.modalContent}>
          <div className='cardTitle h5'>
            Are you sure you want to delete {serviceName}?
          </div>

          <p className='paragraph'>
            The service goes to the <strong>Trash</strong> and out of your
            booking flow. You can restore it from there within 30 days.
          </p>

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
              disabled={isPending}
            >
              {isPending ? "Moving..." : "Yes, move to Trash"}
            </button>
          </div>
        </div>
      </Modal>
    </>
  );
}
