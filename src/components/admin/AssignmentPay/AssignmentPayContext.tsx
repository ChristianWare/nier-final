"use client";

/**
 * Links the Driver + Vehicle form and the Driver Pay form on a booking.
 *
 * Driver pay is kept on the assignment, so before a driver is assigned the
 * pay picked in Driver Pay is held here, and one button under Driver Pay
 * saves the driver, vehicle and pay together.
 */

import {
  createContext,
  useContext,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
  type ReactNode,
} from "react";

export type PendingDriverPay = {
  /** Pay picked before a driver is assigned; null = none picked. */
  paymentCents: number | null;
  /** Share of the customer's tip; null = the default (the full tip). */
  tipCents: number | null;
};

type Ctx = {
  pendingPay: MutableRefObject<PendingDriverPay>;
  /** The Driver + Vehicle form's save, set by that form. */
  assign: MutableRefObject<(() => void) | null>;
  /** True once the Driver + Vehicle form is on the page. */
  assignReady: boolean;
  setAssignReady: (v: boolean) => void;
  assignPending: boolean;
  setAssignPending: (v: boolean) => void;
};

const AssignmentPayCtx = createContext<Ctx | null>(null);

export function AssignmentPayProvider({ children }: { children: ReactNode }) {
  const pendingPay = useRef<PendingDriverPay>({
    paymentCents: null,
    tipCents: null,
  });
  const assign = useRef<(() => void) | null>(null);
  const [assignReady, setAssignReady] = useState(false);
  const [assignPending, setAssignPending] = useState(false);

  const value = useMemo(
    () => ({
      pendingPay,
      assign,
      assignReady,
      setAssignReady,
      assignPending,
      setAssignPending,
    }),
    [assignReady, assignPending],
  );

  return (
    <AssignmentPayCtx.Provider value={value}>
      {children}
    </AssignmentPayCtx.Provider>
  );
}

/** Null when the forms are used on their own (e.g. the new booking wizard). */
export function useAssignmentPay() {
  return useContext(AssignmentPayCtx);
}
