"use client";

import Link from "next/link";
import { PageHeader } from "@/components/PageHeader";
import { StatusMessage } from "@/components/StatusMessage";
import { useResource } from "@/hooks/useResource";
import { apiRequest } from "@/lib/api";
import { occupancyLabel } from "@/lib/labels";
import { Branch, PageResponse } from "@/lib/types";
import { useAuthStore } from "@/store/authStore";
import { useChatStore } from "@/store/chatStore";

export default function HomePage() {
  const user = useAuthStore((state) => state.user);
  const status = useAuthStore((state) => state.status);
  const branches = useResource(
    () => apiRequest<PageResponse<Branch>>("/api/v1/branches?size=50"),
    []
  );

  return (
    <div className="space-y-12">
      <section className="grid gap-10 lg:grid-cols-[1.3fr_0.7fr] lg:items-end">
        <PageHeader
          eyebrow="Firfir, breakfast, and fasting plates"
          title={
            branches.data
              ? `A neighbourhood table in ${branches.data.totalElements} Addis kitchens.`
              : "A neighbourhood table in Addis kitchens."
          }
          description="Order from the branch nearest you. The menu, hours, and kitchen status come from the live restaurant service."
        />
        <div className="flex flex-wrap gap-4 text-sm">
          <Link href="/branches" className="order-button">
            {user?.role === "CUSTOMER" ? "Order from a branch" : "Choose a branch"}
          </Link>
          {status === "guest" ? (
            <Link href="/login" className="border-b border-[var(--line)] pb-1">
              Sign in to order
            </Link>
          ) : null}
          {user?.role === "CUSTOMER" ? (
            <Link href="/order" className="border-b border-[var(--line)] pb-1">
              Your order
            </Link>
          ) : null}
          {user?.role !== "DRIVER" ? (
            <button
              type="button"
              className="border-b border-[var(--line)] pb-1"
              onClick={() => useChatStore.getState().dispatch({ type: "open" })}
            >
              Ask about food
            </button>
          ) : null}
        </div>
      </section>

      <section>
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="font-serif text-2xl">Today’s branches</h2>
          <Link href="/branches" className="text-sm text-[var(--muted)]">
            All branches
          </Link>
        </div>
        {branches.status === "loading" && !branches.data ? <StatusMessage kind="loading">Loading branches...</StatusMessage> : null}
        {branches.status === "error" ? <StatusMessage kind="error">{branches.error}</StatusMessage> : null}
        {branches.status === "ready" && branches.data?.content.length === 0 ? (
          <StatusMessage kind="empty">No branches are listed yet.</StatusMessage>
        ) : null}
        {branches.data ? (
          <ul className="divide-y divide-[var(--line)] border-y border-[var(--line)]">
            {branches.data.content.slice(0, 4).map((branch) => (
              <li key={branch.branchId}>
                <Link href={`/branches/${branch.branchId}`} className="flex flex-wrap items-baseline justify-between gap-4 py-4">
                  <span>
                    <span className="font-serif text-xl">{branch.branchName.replace("Ferfer Tera ", "")}</span>
                    <span className="mt-1 block text-sm text-[var(--muted)]">{branch.address}</span>
                  </span>
                  <span className="text-sm text-[var(--clay)]">
                    {branch.active ? "View menu" : occupancyLabel(branch.occupancyLevel, branch.active)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </div>
  );
}
