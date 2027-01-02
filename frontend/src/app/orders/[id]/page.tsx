"use client";

import { useParams } from "next/navigation";
import { PageHeader } from "@/components/PageHeader";
import { PaymentActions } from "@/components/PaymentActions";
import { RequireAuth } from "@/components/RequireAuth";
import { StatusMessage } from "@/components/StatusMessage";
import { useResource } from "@/hooks/useResource";
import { apiRequest, ApiError, formatEtb } from "@/lib/api";
import { statusLabel } from "@/lib/labels";
import { Order } from "@/lib/types";
import { useState } from "react";

export default function OrderDetailPage() {
  return (
    <RequireAuth roles={["CUSTOMER"]}>
      <OrderDetail />
    </RequireAuth>
  );
}

function OrderDetail() {
  const params = useParams<{ id: string }>();
  const order = useResource(() => apiRequest<Order>(`/api/v1/orders/${params.id}`), [params.id]);
  const [actionError, setActionError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const cancel = async () => {
    try {
      setCancelling(true);
      setActionError(null);
      await apiRequest<Order>(`/api/v1/orders/${params.id}/cancel`, { method: "POST" });
      await order.reload();
    } catch (error) {
      setActionError(error instanceof ApiError ? error.message : "Could not cancel the order.");
    } finally {
      setCancelling(false);
    }
  };

  if (order.status === "loading" && !order.data) {
    return <StatusMessage kind="loading">Loading order...</StatusMessage>;
  }
  if (order.status === "error") {
    return <StatusMessage kind="error">{order.error}</StatusMessage>;
  }
  if (!order.data) {
    return <StatusMessage kind="empty">This order was not found.</StatusMessage>;
  }

  const current = order.data;

  return (
    <section className="max-w-2xl">
      <PageHeader
        eyebrow={current.fulfillmentType.toLowerCase()}
        title={`Order ${current.id}`}
        description={`${statusLabel(current.status)} · ${statusLabel(current.paymentStatus)}`}
      />
      {current.fulfillmentType === "DELIVERY" && current.deliveryStreetAddress ? (
        <p className="mb-4 text-sm text-[var(--muted)]">
          Deliver to {current.deliveryStreetAddress}
          {current.deliverySubCity ? `, ${current.deliverySubCity}` : ""}
          {current.deliveryLatitude != null && current.deliveryLongitude != null
            ? ` · ${current.deliveryLatitude.toFixed(5)}, ${current.deliveryLongitude.toFixed(5)}`
            : ""}
        </p>
      ) : null}
      <ul className="divide-y divide-[var(--line)] border-y border-[var(--line)] text-sm">
        {current.items.map((item) => (
          <li key={item.foodItemId} className="flex justify-between py-3">
            <span>
              {item.quantity} × {item.name}
            </span>
            <span>{formatEtb(item.lineTotal)}</span>
          </li>
        ))}
      </ul>
      <dl className="mt-4 space-y-1 text-sm">
        <div className="flex justify-between">
          <dt>Subtotal</dt>
          <dd>{formatEtb(current.subtotal)}</dd>
        </div>
        <div className="flex justify-between">
          <dt>Delivery</dt>
          <dd>{formatEtb(current.deliveryFee)}</dd>
        </div>
        <div className="flex justify-between font-medium">
          <dt>Total</dt>
          <dd>{formatEtb(current.total)}</dd>
        </div>
      </dl>
      <PaymentActions order={current} onPaid={() => void order.reload()} />
      {current.status === "PENDING" || current.status === "CONFIRMED" ? (
        <button type="button" className="mt-4 text-sm text-[var(--clay)] disabled:opacity-60" onClick={() => void cancel()} disabled={cancelling}>
          {cancelling ? "Cancelling..." : "Cancel order"}
        </button>
      ) : null}
      {cancelling ? <div className="mt-3"><StatusMessage kind="loading">Cancelling order...</StatusMessage></div> : null}
      {actionError ? <div className="mt-3"><StatusMessage kind="error">{actionError}</StatusMessage></div> : null}
    </section>
  );
}
