"use client";

// The add-ons a customer can choose for a ride (Meet & Greet, child
// seats…), from the service's settings in the admin. Used by the public,
// admin and corporate booking tools; the admin's can also waive one.

import {
  addonPriceLabel,
  choosableAddons,
  type AddonPick,
  type ServiceAddonInfo,
} from "@/lib/booking/addons";
import styles from "./AddonPicker.module.css";

export default function AddonPicker({
  addons,
  picks,
  onChange,
  allowWaive = false,
  title = "Add-ons",
}: {
  addons: ServiceAddonInfo[] | null | undefined;
  picks: AddonPick[];
  onChange: (next: AddonPick[]) => void;
  /** The admin booking tool: a chosen add-on can be waived ($0). */
  allowWaive?: boolean;
  title?: string;
}) {
  const list = choosableAddons(addons);
  if (list.length === 0) return null;

  const pickOf = (id: string) => picks.find((p) => p.serviceAddonId === id);
  const set = (id: string, patch: Partial<AddonPick> | null) => {
    const rest = picks.filter((p) => p.serviceAddonId !== id);
    if (patch === null) return onChange(rest);
    const cur = pickOf(id) ?? { serviceAddonId: id, quantity: 1 };
    onChange([...rest, { ...cur, ...patch }]);
  };

  return (
    <div className={`box ${styles.box}`}>
      <div className='cardTitle h5'>{title}</div>
      <div className={styles.list}>
        {list.map((a) => {
          const pick = pickOf(a.id);
          const on = Boolean(pick);
          const max = a.perItem ? Math.max(1, a.maxQuantity) : 1;
          return (
            <div
              key={a.id}
              className={`${styles.item} ${on ? styles.itemOn : ""}`}
            >
              <label className={styles.main}>
                <input
                  type='checkbox'
                  checked={on}
                  onChange={(e) =>
                    set(a.id, e.target.checked ? { quantity: 1 } : null)
                  }
                />
                <span className={styles.text}>
                  <span className={styles.nameRow}>
                    <strong>{a.label}</strong>
                    <span className={styles.price}>
                      {pick?.waived ? (
                        <>
                          <s>{addonPriceLabel(a)}</s> Waived
                        </>
                      ) : (
                        addonPriceLabel(a)
                      )}
                    </span>
                  </span>
                  {a.description ? (
                    <span className={styles.desc}>{a.description}</span>
                  ) : null}
                </span>
              </label>
              {on && (max > 1 || allowWaive) ? (
                <div className={styles.extras}>
                  {max > 1 ? (
                    <label className={styles.qty}>
                      <span>How many</span>
                      <select
                        className='inputBorder'
                        value={pick?.quantity ?? 1}
                        onChange={(e) =>
                          set(a.id, { quantity: Number(e.target.value) })
                        }
                      >
                        {Array.from({ length: max }, (_, i) => i + 1).map(
                          (q) => (
                            <option key={q} value={q}>
                              {q}
                            </option>
                          ),
                        )}
                      </select>
                    </label>
                  ) : null}
                  {allowWaive ? (
                    <label className={styles.waive}>
                      <input
                        type='checkbox'
                        checked={Boolean(pick?.waived)}
                        onChange={(e) =>
                          set(a.id, { waived: e.target.checked })
                        }
                      />
                      <span>Waive (no charge on this ride)</span>
                    </label>
                  ) : null}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
