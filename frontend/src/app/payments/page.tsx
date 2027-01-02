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
import { PageResponse, Payment } from "@/lib/types";

export default function PaymentsPage() {
  return (
    <RequireAuth roles={["CUSTOMER"]}>
      <PaymentsList />
    </RequireAuth>
  );
}

function PaymentsList() {
  const [page, setPage] = useState(0);
  const payments = useResource(() => apiRequest<PageResponse<Payment>>(`/api/v1/payments?size=10&page=${page}`), [page]);

  return (
    <section>
      <PageHeader title="Payments" description="Cash stays pending until the branch marks it received. Online payments stay pending until you verify them." />
      {payments.status === "loading" && !payments.data ? <StatusMessage kind="loading">Loading payments...</StatusMessage> : null}
      {payments.status === "error" ? <StatusMessage kind="error">{payments.error}</StatusMessage> : null}
      {payments.status === "ready" && payments.data?.content.length === 0 && page === 0 ? (
        <StatusMessage kind="empty">You have no payments yet.</StatusMessage>
      ) : null}
      {payments.data ? (
        <ul className="divide-y divide-[var(--line)] border-y border-[var(--line)]">
          {payments.data.content.map((payment) => (
            <li key={payment.id} className="flex flex-wrap items-baseline justify-between gap-4 py-4">
              <span>
                <Link href={`/orders/${payment.orderId}`} className="font-serif text-xl">
                  Order {payment.orderId}
                </Link>
                <span className="mt-1 block text-sm text-[var(--muted)]">
                  {payment.method.toLowerCase()} · {statusLabel(payment.status)}
                </span>
              </span>
              <span>{formatEtb(payment.amount)}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {payments.data ? (
        <Pager
          page={payments.data.number}
          totalPages={payments.data.totalPages}
          first={payments.data.first}
          last={payments.data.last}
          onPage={setPage}
        />
      ) : null}
    </section>
  );
}
