"use client";

import { Suspense } from "react";
import { Toaster } from "react-hot-toast";
import FlashToasts from "@/components/shared/FlashToasts/FlashToasts";
import BrandToast from "@/components/shared/BrandToast/BrandToast";
import styles from "@/components/shared/BrandToast/BrandToast.module.css";

/** Every toast.success / toast.error / toast() on the site, drawn as the
 *  brand's notice card (see BrandToast). How long each stays: */
const MS = { success: 4500, error: 6500, blank: 4500 };

export default function ToastsProvider() {
  return (
    <>
      <Toaster
        position='bottom-right'
        gutter={10}
        containerClassName={styles.stack}
        toastOptions={{
          duration: MS.blank,
          success: { duration: MS.success },
          error: { duration: MS.error },
        }}
      >
        {(t) => <BrandToast t={t} />}
      </Toaster>
      <Suspense fallback={null}>
        <FlashToasts />
      </Suspense>
    </>
  );
}
