"use client";

// Admin → Services → a service → Add-ons. The extras customers can choose
// on this service (Meet & Greet, child seats…) with their prices, and
// whether the service takes extra stops and what each costs. Saved
// separately from the service's other settings.

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import {
  saveServiceAddons,
  type ServiceAddonInput,
} from "../../../../actions/admin/serviceAddons";
import styles from "./ServiceAddonsEditor.module.css";

type AddonType = ServiceAddonInput["type"];

export type ServiceAddonRow = {
  id: string;
  type: AddonType;
  label: string;
  description: string | null;
  priceCents: number;
  perItem: boolean;
  maxQuantity: number;
  toDriver: boolean;
  active: boolean;
};

type Row = {
  key: string;
  type: AddonType;
  label: string;
  description: string;
  price: string;
  perItem: boolean;
  maxQuantity: string;
  toDriver: boolean;
  active: boolean;
};

const PRESETS: { label: string; row: Omit<Row, "key"> }[] = [
  {
    label: "Meet & Greet",
    row: {
      type: "MEET_GREET",
      label: "Meet & Greet",
      description:
        "Your chauffeur meets you inside baggage claim with a name sign.",
      price: "15.00",
      perItem: false,
      maxQuantity: "1",
      toDriver: true,
      active: true,
    },
  },
  {
    label: "Child seat",
    row: {
      type: "CHILD_SEAT",
      label: "Child seat",
      description: "Infant, convertible or booster. Tell us which in notes.",
      price: "10.00",
      perItem: true,
      maxQuantity: "3",
      toDriver: false,
      active: true,
    },
  },
  {
    label: "Something else",
    row: {
      type: "OTHER",
      label: "",
      description: "",
      price: "",
      perItem: false,
      maxQuantity: "1",
      toDriver: false,
      active: true,
    },
  },
];

const money = (cents: number) => (cents / 100).toFixed(2);
const toCents = (v: string) =>
  Math.round(Number(v.replace(/[$,\s]/g, "")) * 100);
let n = 0;
const newKey = () => `row-${Date.now()}-${(n += 1)}`;

function toRow(a: ServiceAddonRow): Row {
  return {
    key: a.id,
    type: a.type,
    label: a.label,
    description: a.description ?? "",
    price: money(a.priceCents),
    perItem: a.perItem,
    maxQuantity: String(a.maxQuantity),
    toDriver: a.toDriver,
    active: a.active,
  };
}

export default function ServiceAddonsEditor({
  serviceId,
  serviceName,
  isHourly,
  initial,
}: {
  serviceId: string;
  serviceName: string;
  /** Hourly services don't take extra stops (the route is the booking's). */
  isHourly: boolean;
  initial: ServiceAddonRow[];
}) {
  const router = useRouter();
  const initialStop = initial.find((a) => a.type === "EXTRA_STOP");
  const [stopOn, setStopOn] = useState(Boolean(initialStop?.active));
  const [stopPrice, setStopPrice] = useState(
    initialStop ? money(initialStop.priceCents) : "15.00",
  );
  const [rows, setRows] = useState<Row[]>(
    initial.filter((a) => a.type !== "EXTRA_STOP").map(toRow),
  );
  const [saving, setSaving] = useState(false);
  const [savedSnapshot, setSavedSnapshot] = useState(() =>
    JSON.stringify({
      stopOn: Boolean(initialStop?.active),
      stopPrice: initialStop ? money(initialStop.priceCents) : "15.00",
      rows: initial.filter((a) => a.type !== "EXTRA_STOP").map(toRow),
    }),
  );
  const dirty = useMemo(
    () => JSON.stringify({ stopOn, stopPrice, rows }) !== savedSnapshot,
    [stopOn, stopPrice, rows, savedSnapshot],
  );

  const update = (key: string, patch: Partial<Row>) =>
    setRows((list) =>
      list.map((r) => (r.key === key ? { ...r, ...patch } : r)),
    );
  const remove = (key: string) =>
    setRows((list) => list.filter((r) => r.key !== key));
  const add = (preset: Omit<Row, "key">) =>
    setRows((list) => [...list, { ...preset, key: newKey() }]);

  async function save() {
    const out: ServiceAddonInput[] = [];
    if (!isHourly && (stopOn || initialStop)) {
      out.push({
        type: "EXTRA_STOP",
        label: "Extra stop",
        priceCents: toCents(stopPrice),
        perItem: true,
        maxQuantity: 1,
        active: stopOn,
      });
    }
    for (const r of rows) {
      out.push({
        type: r.type,
        label: r.label,
        description: r.description,
        priceCents: toCents(r.price),
        perItem: r.perItem,
        maxQuantity: Number(r.maxQuantity) || 1,
        toDriver: r.toDriver,
        active: r.active,
      });
    }
    if (out.some((a) => !Number.isFinite(a.priceCents))) {
      toast.error("Enter each price as a number, like 15.00.");
      return;
    }
    setSaving(true);
    try {
      const res = await saveServiceAddons(serviceId, out);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Add-ons saved");
      setSavedSnapshot(JSON.stringify({ stopOn, stopPrice, rows }));
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={styles.wrap}>
      {!isHourly ? (
        <div className={styles.stopRow}>
          <label className={styles.check}>
            <input
              type='checkbox'
              checked={stopOn}
              onChange={(e) => setStopOn(e.target.checked)}
            />
            <span>
              <strong>Extra stops</strong>
              <span className={styles.sub}>
                Customers can add stops along the route, priced per stop. Turned
                off, {serviceName} takes no extra stops.
              </span>
            </span>
          </label>
          <label className={styles.inline}>
            <span className={styles.fieldLabel}>Per stop</span>
            <span className={styles.moneyField}>
              <span>$</span>
              <input
                className='inputBorder'
                inputMode='decimal'
                value={stopPrice}
                disabled={!stopOn}
                onChange={(e) => setStopPrice(e.target.value)}
                aria-label='Price per extra stop'
              />
            </span>
          </label>
        </div>
      ) : null}

      <div className={styles.listHead}>
        <span className='cardTitle h5'>Add-ons customers can choose</span>
        <span className='miniNote'>
          Shown in the booking tools for {serviceName}, and listed on the price,
          emails, receipts and invoices.
        </span>
      </div>

      {rows.length === 0 ? (
        <p className='miniNote'>No add-ons yet. Add one below.</p>
      ) : (
        <div className={styles.list}>
          {rows.map((r) => (
            <div
              key={r.key}
              className={`${styles.item} ${r.active ? "" : styles.itemOff}`}
            >
              <div className={styles.itemGrid}>
                <label className={styles.field}>
                  <span className={styles.fieldLabel}>Name</span>
                  <input
                    className='inputBorder'
                    value={r.label}
                    maxLength={60}
                    placeholder='e.g. Meet & Greet'
                    onChange={(e) => update(r.key, { label: e.target.value })}
                  />
                </label>
                <label className={styles.field}>
                  <span className={styles.fieldLabel}>Price</span>
                  <span className={styles.moneyField}>
                    <span>$</span>
                    <input
                      className='inputBorder'
                      inputMode='decimal'
                      value={r.price}
                      placeholder='15.00'
                      onChange={(e) => update(r.key, { price: e.target.value })}
                    />
                  </span>
                </label>
                <label className={styles.field}>
                  <span className={styles.fieldLabel}>Charged</span>
                  <select
                    className='inputBorder'
                    value={r.perItem ? "item" : "ride"}
                    onChange={(e) =>
                      update(r.key, { perItem: e.target.value === "item" })
                    }
                  >
                    <option value='ride'>Once per ride</option>
                    <option value='item'>Per item (pick how many)</option>
                  </select>
                </label>
                {r.perItem ? (
                  <label className={styles.field}>
                    <span className={styles.fieldLabel}>Up to</span>
                    <input
                      className='inputBorder'
                      type='number'
                      min={1}
                      max={20}
                      value={r.maxQuantity}
                      onChange={(e) =>
                        update(r.key, { maxQuantity: e.target.value })
                      }
                    />
                  </label>
                ) : null}
                <label className={`${styles.field} ${styles.full}`}>
                  <span className={styles.fieldLabel}>
                    What customers see (optional)
                  </span>
                  <input
                    className='inputBorder'
                    value={r.description}
                    maxLength={200}
                    placeholder='One short line, e.g. Your chauffeur meets you inside baggage claim.'
                    onChange={(e) =>
                      update(r.key, { description: e.target.value })
                    }
                  />
                </label>
              </div>
              <div className={styles.itemFoot}>
                <label className={styles.check}>
                  <input
                    type='checkbox'
                    checked={r.toDriver}
                    onChange={(e) =>
                      update(r.key, { toDriver: e.target.checked })
                    }
                  />
                  <span>Goes to the driver in full</span>
                </label>
                <label className={styles.check}>
                  <input
                    type='checkbox'
                    checked={r.active}
                    onChange={(e) =>
                      update(r.key, { active: e.target.checked })
                    }
                  />
                  <span>Offered</span>
                </label>
                <button
                  type='button'
                  className={styles.remove}
                  onClick={() => remove(r.key)}
                >
                  Remove
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className={styles.addRow}>
        <span className={styles.fieldLabel}>Add</span>
        {PRESETS.filter(
          (p) =>
            p.row.type === "OTHER" || !rows.some((r) => r.type === p.row.type),
        ).map((p) => (
          <button
            key={p.label}
            type='button'
            className={styles.addBtn}
            onClick={() => add(p.row)}
          >
            + {p.label}
          </button>
        ))}
      </div>

      <div className={styles.footer}>
        <p className='miniNote'>
          &ldquo;Goes to the driver in full&rdquo; pays the driver the whole
          add-on, on top of their percentage of the ride. Rides already booked
          keep the add-ons and prices they were booked with.
        </p>
        <button
          type='button'
          className='primaryBtn'
          disabled={!dirty || saving}
          onClick={save}
        >
          {saving ? "Saving…" : "Save add-ons"}
        </button>
      </div>
    </div>
  );
}
