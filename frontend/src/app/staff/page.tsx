"use client";

import { useMemo, useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { Pager } from "@/components/Pager";
import { RequireAuth } from "@/components/RequireAuth";
import { StatusMessage } from "@/components/StatusMessage";
import { useResource } from "@/hooks/useResource";
import { apiRequest, ApiError, formatEtb } from "@/lib/api";
import { occupancyLabel, statusLabel } from "@/lib/labels";
import { Branch, Order, PageResponse, Payment } from "@/lib/types";

const COLUMNS = ["PENDING", "CONFIRMED", "PREPARING", "READY", "OUT_FOR_DELIVERY"] as const;

function nextStep(order: Order): { status: string; label: string } | null {
  if (order.status === "PENDING") {
    return { status: "CONFIRMED", label: "Confirm" };
  }
  if (order.status === "CONFIRMED") {
    return { status: "PREPARING", label: "Start preparing" };
  }
  if (order.status === "PREPARING") {
    return { status: "READY", label: "Mark ready" };
  }
  if (order.status === "READY") {
    return order.fulfillmentType === "PICKUP"
      ? { status: "COMPLETED", label: "Complete pickup" }
      : { status: "OUT_FOR_DELIVERY", label: "Send out" };
  }
  if (order.status === "OUT_FOR_DELIVERY") {
    return { status: "DELIVERED", label: "Mark delivered" };
  }
  return null;
}

export default function StaffPage() {
  return (
    <RequireAuth roles={["STAFF", "ADMIN"]}>
      <StaffDesk />
    </RequireAuth>
  );
}

function StaffDesk() {
  const [branchId, setBranchId] = useState<number | "">("");
  const [paymentPage, setPaymentPage] = useState(0);
  const [columnPage, setColumnPage] = useState<Record<(typeof COLUMNS)[number], number>>({
    PENDING: 0,
    CONFIRMED: 0,
    PREPARING: 0,
    READY: 0,
    OUT_FOR_DELIVERY: 0,
  });
  const branches = useResource(() => apiRequest<PageResponse<Branch>>("/api/v1/branches?size=50"), []);
  const desk = useResource(async () => {
    const branchQuery = branchId === "" ? "" : `&branchId=${branchId}`;
    const [payments, ...statusPages] = await Promise.all([
      apiRequest<PageResponse<Payment>>(`/api/v1/staff/payments?size=20&page=${paymentPage}${branchQuery}`),
      ...COLUMNS.map((status) =>
        apiRequest<PageResponse<Order>>(
          `/api/v1/staff/orders?status=${status}&size=20&page=${columnPage[status]}${branchQuery}`
        )
      ),
    ]);
    return {
      payments,
      columns: COLUMNS.map((status, index) => ({ status, page: statusPages[index] })),
    };
  }, [branchId, paymentPage, columnPage.PENDING, columnPage.CONFIRMED, columnPage.PREPARING, columnPage.READY, columnPage.OUT_FOR_DELIVERY]);
  const [actionError, setActionError] = useState<string | null>(null);
  const [acting, setActing] = useState(false);

  const branchName = useMemo(() => {
    const names = new Map((branches.data?.content ?? []).map((branch) => [branch.branchId, branch.branchName]));
    return (id: number) => names.get(id)?.replace("Ferfer Tera ", "") ?? `Branch ${id}`;
  }, [branches.data]);

  const runAction = async (work: () => Promise<void>, fallback: string) => {
    try {
      setActing(true);
      setActionError(null);
      await work();
      await desk.reload();
    } catch (error) {
      setActionError(error instanceof ApiError ? error.message : fallback);
    } finally {
      setActing(false);
    }
  };

  if (branches.status === "loading" && !branches.data) {
    return <StatusMessage kind="loading">Loading kitchen desk...</StatusMessage>;
  }
  if (branches.status === "error") {
    return <StatusMessage kind="error">{branches.error}</StatusMessage>;
  }

  const columns = desk.data?.columns ?? [];
  const payments = desk.data?.payments.content ?? [];
  const branchList = branches.data?.content ?? [];
  const orderCount = columns.reduce((sum, column) => sum + column.page.content.length, 0);

  return (
    <section className="space-y-10">
      <PageHeader
        title="Kitchen"
        description="Confirm only after payment. Each ticket shows the dishes, branch, and the next kitchen step."
      />
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={`chip ${branchId === "" ? "chip-active" : ""}`}
          onClick={() => {
            setBranchId("");
            setPaymentPage(0);
            setColumnPage({ PENDING: 0, CONFIRMED: 0, PREPARING: 0, READY: 0, OUT_FOR_DELIVERY: 0 });
          }}
        >
          All branches
        </button>
        {branchList.map((branch) => (
          <button
            key={branch.branchId}
            type="button"
            className={`chip ${branchId === branch.branchId ? "chip-active" : ""}`}
            onClick={() => {
              setBranchId(branch.branchId);
              setPaymentPage(0);
              setColumnPage({ PENDING: 0, CONFIRMED: 0, PREPARING: 0, READY: 0, OUT_FOR_DELIVERY: 0 });
            }}
          >
            {branch.branchName.replace("Ferfer Tera ", "")} · {occupancyLabel(branch.occupancyLevel, branch.active)}
          </button>
        ))}
      </div>
      {actionError ? <StatusMessage kind="error">{actionError}</StatusMessage> : null}
      {acting ? <StatusMessage kind="loading">Updating the kitchen desk...</StatusMessage> : null}
      {desk.status === "loading" && !desk.data ? <StatusMessage kind="loading">Loading kitchen tickets...</StatusMessage> : null}
      {desk.status === "error" ? <StatusMessage kind="error">{desk.error}</StatusMessage> : null}
      {desk.data && orderCount === 0 ? <StatusMessage kind="empty">No orders to show.</StatusMessage> : null}
      <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
        {columns.map((column) => {
          const columnOrders = column.page.content;
          return (
            <section key={column.status} className="border border-[var(--line)] bg-[var(--paper)] p-4">
              <h2 className="font-serif text-xl">{statusLabel(column.status)}</h2>
              {columnOrders.length === 0 ? (
                <p className="mt-3 text-sm text-[var(--muted)]">None</p>
              ) : (
                <ul className="mt-3 space-y-4">
                  {columnOrders.map((order) => {
                    const step = nextStep(order);
                    const waitingForPayment = order.status === "PENDING" && order.paymentStatus !== "PAID";
                    return (
                      <li key={order.id} className="border-t border-[var(--line)] pt-3">
                        <p className="font-medium">Order {order.id}</p>
                        <p className="text-sm text-[var(--muted)]">
                          {branchName(order.branchId)} · {order.fulfillmentType.toLowerCase()} · {statusLabel(order.paymentStatus)}
                        </p>
                        <ul className="mt-2 space-y-1 text-sm">
                          {order.items.map((item) => (
                            <li key={`${order.id}-${item.foodItemId}`}>
                              {item.quantity} × {item.name}
                            </li>
                          ))}
                        </ul>
                        <p className="mt-2 text-sm">{formatEtb(order.total)}</p>
                        <div className="mt-3 flex flex-wrap gap-3 text-sm">
                          {waitingForPayment ? (
                            <span className="text-[var(--muted)]">Waiting for payment</span>
                          ) : step ? (
                            <button
                              type="button"
                              className="text-[var(--clay)] disabled:opacity-60"
                              disabled={acting}
                              onClick={() =>
                                void runAction(
                                  () =>
                                    apiRequest<Order>(`/api/v1/staff/orders/${order.id}/status`, {
                                      method: "PATCH",
                                      body: JSON.stringify({ status: step.status }),
                                    }).then(() => undefined),
                                  "Could not update the order."
                                )
                              }
                            >
                              {step.label}
                            </button>
                          ) : null}
                          {order.status === "PENDING" || order.status === "CONFIRMED" ? (
                            <button
                              type="button"
                              className="disabled:opacity-60"
                              disabled={acting}
                              onClick={() =>
                                void runAction(
                                  () =>
                                    apiRequest(`/api/v1/staff/orders/${order.id}/cancel`, { method: "POST" }).then(
                                      () => undefined
                                    ),
                                  "Could not cancel the order."
                                )
                              }
                            >
                              Cancel
                            </button>
                          ) : null}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
              <Pager
                page={column.page.number}
                totalPages={column.page.totalPages}
                first={column.page.first}
                last={column.page.last}
                onPage={(page) => setColumnPage((current) => ({ ...current, [column.status]: page }))}
              />
            </section>
          );
        })}
      </div>
      <section>
        <h2 className="font-serif text-2xl">Payments</h2>
        {desk.data && payments.length === 0 ? (
          <div className="mt-3">
            <StatusMessage kind="empty">No payments to show.</StatusMessage>
          </div>
        ) : (
          <ul className="mt-3 divide-y divide-[var(--line)] border-y border-[var(--line)]">
            {payments.map((payment) => (
              <li key={payment.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <span>
                  Order {payment.orderId} · {branchName(payment.branchId)} · {payment.method.toLowerCase()} ·{" "}
                  {statusLabel(payment.status)} · {formatEtb(payment.amount)}
                </span>
                {payment.method === "CASH" && payment.status === "PENDING" ? (
                  <button
                    type="button"
                    className="text-[var(--clay)] disabled:opacity-60"
                    disabled={acting}
                    onClick={() =>
                      void runAction(
                        () =>
                          apiRequest<Payment>(`/api/v1/staff/payments/${payment.id}/receive`, { method: "POST" }).then(
                            () => undefined
                          ),
                        "Could not mark cash received."
                      )
                    }
                  >
                    Mark cash received
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {desk.data ? (
          <Pager
            page={desk.data.payments.number}
            totalPages={desk.data.payments.totalPages}
            first={desk.data.payments.first}
            last={desk.data.payments.last}
            onPage={setPaymentPage}
          />
        ) : null}
      </section>
    </section>
  );
}
