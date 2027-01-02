"use client";

import { useEffect, useReducer, useRef } from "react";
import { StatusMessage } from "@/components/StatusMessage";
import { apiRequest, ApiError, newIdempotencyKey } from "@/lib/api";
import { Order, Payment } from "@/lib/types";

type PaymentState = {
  payment: Payment | null;
  loading: boolean;
  submitting: boolean;
  error: string | null;
};

type PaymentAction =
  | { type: "loading" }
  | { type: "submit" }
  | { type: "ready"; payment: Payment | null }
  | { type: "fail"; error: string };

function paymentReducer(state: PaymentState, action: PaymentAction): PaymentState {
  switch (action.type) {
    case "loading":
      return { ...state, loading: true, error: null };
    case "submit":
      return { ...state, submitting: true, error: null };
    case "ready":
      return { payment: action.payment, loading: false, submitting: false, error: null };
    case "fail":
      return { ...state, loading: false, submitting: false, error: action.error };
  }
}

export function PaymentActions({ order, onPaid }: { order: Order; onPaid: () => void }) {
  const [state, dispatch] = useReducer(paymentReducer, {
    payment: null,
    loading: order.paymentStatus !== "PAID",
    submitting: false,
    error: null,
  });
  const idempotencyKeys = useRef<Partial<Record<"CASH" | "SIMULATED", string>>>({});

  useEffect(() => {
    if (order.paymentStatus === "PAID") {
      dispatch({ type: "ready", payment: null });
      return;
    }
    let cancelled = false;
    dispatch({ type: "loading" });
    apiRequest<Payment>(`/api/v1/payments/orders/${order.id}`)
      .then((payment) => {
        if (!cancelled) {
          dispatch({ type: "ready", payment });
        }
      })
      .catch((error) => {
        if (cancelled) {
          return;
        }
        if (error instanceof ApiError && error.status === 404) {
          dispatch({ type: "ready", payment: null });
          return;
        }
        dispatch({
          type: "fail",
          error: error instanceof ApiError ? error.message : "Could not load payment.",
        });
      });
    return () => {
      cancelled = true;
    };
  }, [order.id, order.paymentStatus]);

  const startPayment = async (method: "CASH" | "SIMULATED") => {
    dispatch({ type: "submit" });
    const idempotencyKey = idempotencyKeys.current[method] ?? newIdempotencyKey();
    idempotencyKeys.current[method] = idempotencyKey;
    try {
      const created = await apiRequest<Payment>("/api/v1/payments", {
        method: "POST",
        idempotencyKey,
        body: JSON.stringify({ orderId: order.id, method }),
      });
      dispatch({ type: "ready", payment: created });
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        try {
          const existing = await apiRequest<Payment>(`/api/v1/payments/orders/${order.id}`);
          dispatch({ type: "ready", payment: existing });
          return;
        } catch {
          // Keep the original conflict message if the existing payment cannot be loaded.
        }
      }
      dispatch({
        type: "fail",
        error: error instanceof ApiError ? error.message : "Could not start payment.",
      });
    }
  };

  const verify = async () => {
    if (!state.payment) {
      return;
    }
    dispatch({ type: "submit" });
    try {
      const verified = await apiRequest<Payment>(`/api/v1/payments/${state.payment.id}/verify`, { method: "POST" });
      dispatch({ type: "ready", payment: verified });
      onPaid();
    } catch (error) {
      dispatch({
        type: "fail",
        error: error instanceof ApiError ? error.message : "Could not verify payment.",
      });
    }
  };

  if (order.paymentStatus === "PAID") {
    return <p className="mt-6 text-sm text-[var(--muted)]">This order is paid.</p>;
  }

  return (
    <div className="mt-6 space-y-3">
      {state.loading ? <StatusMessage kind="loading">Loading payment...</StatusMessage> : null}
      {!state.loading && !state.payment ? (
        <div className="flex flex-wrap gap-4 text-sm">
          {order.fulfillmentType === "PICKUP" ? (
            <button type="button" className="border-b border-[var(--line)]" onClick={() => void startPayment("CASH")} disabled={state.submitting}>
              Pay cash at pickup
            </button>
          ) : null}
          <button type="button" className="border-b border-[var(--clay)] text-[var(--clay)]" onClick={() => void startPayment("SIMULATED")} disabled={state.submitting}>
            Pay online
          </button>
        </div>
      ) : null}
      {state.payment?.method === "CASH" && state.payment.status !== "PAID" ? (
        <p className="text-sm text-[var(--muted)]">Cash payment is waiting for staff to mark it received.</p>
      ) : null}
      {state.payment?.method === "SIMULATED" && state.payment.status === "PAID" ? (
        <p className="text-sm text-[var(--muted)]">Online payment verified.</p>
      ) : null}
      {state.payment?.method === "SIMULATED" && state.payment.status !== "PAID" ? (
        <button type="button" className="bg-[var(--ink)] px-4 py-2 text-sm text-[var(--paper)]" onClick={() => void verify()} disabled={state.submitting}>
          Verify simulated payment
        </button>
      ) : null}
      {state.submitting ? <StatusMessage kind="loading">Updating payment...</StatusMessage> : null}
      {state.error ? <StatusMessage kind="error">{state.error}</StatusMessage> : null}
    </div>
  );
}
