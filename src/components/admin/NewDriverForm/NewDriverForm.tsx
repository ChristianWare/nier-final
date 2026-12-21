"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import styles from "./NewDriverForm.module.css";
import { adminCreateDriver } from "../../../../actions/admin/createDriver";

const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
const PHOTO_MAX_MB = 10;

/** Shrinks a photo to fit 900px on its longest side, as a JPEG, so it
 *  uploads quickly (the server crops it to a 400px square on the face). */
async function shrinkPhoto(file: File): Promise<File> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 900 / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas");
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.86),
  );
  if (!blob) throw new Error("no blob");
  return new File([blob], "headshot.jpg", { type: "image/jpeg" });
}

/** (602) 555-5555 as it's typed, 10 digits at most (a leading US 1, as
 *  in +1 602…, is dropped). */
function formatPhone(value: string): string {
  let digits = value.replace(/\D/g, "");
  if (digits.length > 10 && digits.startsWith("1")) digits = digits.slice(1);
  digits = digits.slice(0, 10);
  if (digits.length < 4) return digits;
  if (digits.length < 7) return `(${digits.slice(0, 3)}) ${digits.slice(3)}`;
  return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
}

export default function NewDriverForm() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [phone, setPhone] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  async function choosePhoto(file: File | undefined) {
    if (!file) return;
    if (!PHOTO_TYPES.includes(file.type)) {
      setPhotoError("Choose a JPG, PNG or WebP photo.");
      return;
    }
    if (file.size > PHOTO_MAX_MB * 1024 * 1024) {
      setPhotoError(`Choose a photo under ${PHOTO_MAX_MB}MB.`);
      return;
    }
    setPhotoError(null);
    setPreparing(true);
    try {
      const small = await shrinkPhoto(file);
      setPhoto(small);
      setPreview(URL.createObjectURL(small));
    } catch {
      setPhotoError("That photo couldn't be read. Try another one.");
    } finally {
      setPreparing(false);
    }
  }

  return (
    <form
      className={styles.form}
      onSubmit={(e) => {
        e.preventDefault();
        if (!photo) {
          setPhotoError("Add a headshot of the driver.");
          toast.error("Add a headshot of the driver.");
          return;
        }
        const formData = new FormData(e.currentTarget);
        formData.set("photo", photo);

        startTransition(async () => {
          const res = await adminCreateDriver(formData);
          if (!res.ok) {
            toast.error(res.error);
            return;
          }
          toast.success("Driver added");
          router.push(`/admin/drivers/${res.id}`);
          router.refresh();
        });
      }}
    >
      <fieldset className={styles.group} disabled={isPending}>
        <h2 className='cardTitle h5'>Driver</h2>

        <div className={styles.headshotRow}>
          <button
            type='button'
            className={`${styles.headshot} ${photoError ? styles.headshotError : ""}`}
            onClick={() => fileRef.current?.click()}
            aria-label={preview ? "Change headshot" : "Add headshot"}
          >
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview} alt='' className={styles.headshotImg} />
            ) : (
              <svg
                viewBox='0 0 24 24'
                className={styles.headshotIcon}
                aria-hidden='true'
              >
                <circle cx='12' cy='8' r='4' />
                <path d='M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7' />
              </svg>
            )}
          </button>
          <div className={styles.headshotText}>
            <span className={styles.label}>Headshot</span>
            <button
              type='button'
              className={styles.smallBtn}
              onClick={() => fileRef.current?.click()}
              disabled={preparing}
            >
              {preparing
                ? "Preparing..."
                : preview
                  ? "Change photo"
                  : "Choose photo"}
            </button>
            <span className={photoError ? styles.errorText : "miniNote"}>
              {photoError ??
                "A clear photo of their face. JPG, PNG or WebP. It's cropped to a square around the face."}
            </span>
          </div>
          <input
            ref={fileRef}
            type='file'
            accept='image/jpeg,image/png,image/webp'
            className={styles.fileInput}
            onChange={(e) => {
              choosePhoto(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </div>

        <div className={styles.grid2}>
          <Field label='Full name'>
            <input
              name='name'
              className='inputBorder'
              autoComplete='off'
              required
              minLength={2}
            />
          </Field>
          <Field label='Phone'>
            <input
              name='phone'
              type='tel'
              inputMode='tel'
              className='inputBorder'
              autoComplete='off'
              placeholder='(602) 555-5555'
              required
              pattern='\(\d{3}\) \d{3}-\d{4}'
              title='A 10-digit phone number, e.g. (602) 555-5555'
              value={phone}
              onChange={(e) => setPhone(formatPhone(e.target.value))}
            />
          </Field>
        </div>

        <Field
          label='Email'
          hint='We email them a welcome with how to sign in: with Google, or by setting a password through “Forgot password”. Admins get a “New driver added” email.'
        >
          <input
            name='email'
            type='email'
            className='inputBorder'
            autoComplete='off'
            required
          />
        </Field>
      </fieldset>

      <fieldset className={styles.group} disabled={isPending}>
        <div className={styles.groupHead}>
          <h2 className='cardTitle h5'>Pay</h2>
          <p className='miniNote'>
            Optional. You can add their license, insurance and 1099 details on
            the next page.
          </p>
        </div>
        <div className={styles.grid2}>
          <Field
            label='Pay rate (% of the ride)'
            hint="Their share of each ride's full price. Tips go to the driver in full."
          >
            <input
              name='payPercent'
              type='number'
              min='0'
              max='100'
              step='0.5'
              placeholder='e.g. 60'
              className='inputBorder'
            />
          </Field>
          <div className={styles.field}>
            <span className={styles.label}>Paid per ride</span>
            <label className={styles.check}>
              <input type='checkbox' name='paidPerRide' defaultChecked />
              Fill in their pay on each completed ride
            </label>
            <span className='miniNote'>
              Turn this off for owners and salaried drivers.
            </span>
          </div>
        </div>
      </fieldset>

      <div className={styles.actions}>
        <button
          type='submit'
          className='primaryBtn'
          disabled={isPending || preparing}
        >
          {isPending ? "Adding driver..." : "Add driver"}
        </button>
      </div>
    </form>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className={styles.field}>
      <span className={styles.label}>{label}</span>
      {children}
      {hint ? <span className='miniNote'>{hint}</span> : null}
    </label>
  );
}
