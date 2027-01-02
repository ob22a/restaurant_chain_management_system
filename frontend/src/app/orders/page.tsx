"use client";

import Link from "next/link";
import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { Pager } from "@/components/Pager";
import { RequireAuth } from "@/components/RequireAuth";
import { StatusMessage } from "@/components/StatusMessage";
import { useResource } from "@/hooks/useResource";
import { apiRequest, formatEtb } from "@/lib/api";
import { statusLabel } from "@/lib/labels";
import { Order, PageResponse } from "@/lib/types";

export default function OrdersPage() {
  return (
    <RequireAuth roles={["CUSTOMER"]}>
      <OrdersList />
    </RequireAuth>
  );
}

function OrdersList() {
  const [page, setPage] = useState(0);
  const orders = useResource(() => apiRequest<PageResponse<Order>>(`/api/v1/orders?size=10&page=${page}`), [page]);

  return (
    <section>
      <PageHeader title="Orders" description="Open an order to pay, follow the kitchen, or cancel while it is still early." />
      {orders.status === "loading" && !orders.data ? <StatusMessage kind="loading">Loading your orders...</StatusMessage> : null}
      {orders.status === "error" ? <StatusMessage kind="error">{orders.error}</StatusMessage> : null}
      {orders.status === "ready" && orders.data?.content.length === 0 && page === 0 ? (
        <StatusMessage kind="empty">You have no orders yet.</StatusMessage>
      ) : null}
      {orders.data ? (
        <ul className="divide-y divide-[var(--line)] border-y border-[var(--line)]">
          {orders.data.content.map((order) => (
            <li key={order.id}>
              <Link href={`/orders/${order.id}`} className="flex flex-wrap items-baseline justify-between gap-4 py-4">
                <span>
                  <span className="font-serif text-xl">Order {order.id}</span>
                  <span className="mt-1 block text-sm text-[var(--muted)]">
                    {order.fulfillmentType.toLowerCase()} · {statusLabel(order.status)} · {statusLabel(order.paymentStatus)}
                  </span>
                </span>
                <span>{formatEtb(order.total)}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      {orders.data ? (
        <Pager
          page={orders.data.number}
          totalPages={orders.data.totalPages}
          first={orders.data.first}
          last={orders.data.last}
          onPage={setPage}
        />
      ) : null}
    </section>
  );
}
