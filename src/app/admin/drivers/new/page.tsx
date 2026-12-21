import Link from "next/link";
import Arrow from "@/components/shared/icons/Arrow/Arrow";
import NewDriverForm from "@/components/admin/NewDriverForm/NewDriverForm";
import styles from "@/components/admin/NewDriverForm/NewDriverForm.module.css";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default function NewDriverPage() {
  return (
    <section className={styles.page}>
      <h1 className={`${styles.heading} h2`}>New Driver</h1>
      <Link href='/admin/drivers' className='backBtn'>
        <Arrow className='backArrow' /> Back
      </Link>
      <p className={styles.intro}>
        Add a driver to the team. Once added, you can assign them rides, and
        they can sign in to the driver dashboard.
      </p>
      <NewDriverForm />
    </section>
  );
}
