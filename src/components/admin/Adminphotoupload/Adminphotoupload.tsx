/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import AdminPhotoModal from "../Adminphotomodal/Adminphotomodal";
import styles from "./AdminPhotoUpload.module.css";

interface Props {
  userId: string;
  currentImage: string | null;
  userName: string | null;
  defaultImage: any; // StaticImageData from next/image
  /** Size of the circle in px (default 80). */
  size?: number;
  /** A red ring around the photo (the driver page). */
  ring?: boolean;
  /** With no photo, show these initials instead of the default image. */
  initials?: string;
}

export default function AdminPhotoUpload({
  userId,
  currentImage,
  userName,
  defaultImage,
  size = 80,
  ring = false,
  initials,
}: Props) {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [displayImage, setDisplayImage] = useState(currentImage);
  const router = useRouter();

  const handleSuccess = (newImageUrl: string) => {
    setDisplayImage(newImageUrl);
    // Refresh the page data
    router.refresh();
  };

  return (
    <>
      <div
        className={`${styles.profileImageWrap} ${ring ? styles.ring : ""}`}
        style={{ width: size, height: size }}
      >
        {displayImage ? (
          <Image
            src={displayImage}
            alt={userName || "User"}
            title={userName || "User"}
            width={size * 2}
            height={size * 2}
            className={styles.profileImage}
          />
        ) : initials ? (
          <button
            type='button'
            className={styles.initials}
            style={{ fontSize: Math.round(size * 0.34) }}
            onClick={() => setIsModalOpen(true)}
            title='Add a photo'
          >
            {initials}
          </button>
        ) : (
          <Image
            src={defaultImage}
            alt={userName || "User"}
            title={userName || "User"}
            width={size * 2}
            height={size * 2}
            className={styles.profileImage}
            placeholder='blur'
          />
        )}
        <button
          type='button'
          className={styles.editBtn}
          onClick={() => setIsModalOpen(true)}
          aria-label={displayImage ? "Change photo" : "Add photo"}
          title={displayImage ? "Change photo" : "Add photo"}
        >
          <svg
            viewBox='0 0 24 24'
            className={styles.cameraIcon}
            aria-hidden='true'
          >
            <path d='M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z' />
            <circle cx='12' cy='13' r='3' />
          </svg>
        </button>
      </div>

      <AdminPhotoModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        userId={userId}
        currentImage={displayImage}
        userName={userName}
        onSuccess={handleSuccess}
      />
    </>
  );
}
