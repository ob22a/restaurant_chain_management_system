"use client";

import Link from "next/link";
import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { Pager } from "@/components/Pager";
import { StatusMessage } from "@/components/StatusMessage";
import { useResource } from "@/hooks/useResource";
import { apiRequest } from "@/lib/api";
import { occupancyLabel } from "@/lib/labels";
import { Branch, PageResponse } from "@/lib/types";

export default function BranchesPage() {
  const [page, setPage] = useState(0);
  const branches = useResource(
    () => apiRequest<PageResponse<Branch>>(`/api/v1/branches?size=20&page=${page}`),
    [page]
  );

  return (
    <section>
      <PageHeader
        eyebrow="Kitchens"
        title="Branches"
        description="Each kitchen keeps its own hours, occupancy, and menu. Gerji is listed even while paused."
      />
      {branches.status === "loading" && !branches.data ? <StatusMessage kind="loading">Loading branches...</StatusMessage> : null}
      {branches.status === "error" ? <StatusMessage kind="error">{branches.error}</StatusMessage> : null}
      {branches.status === "ready" && branches.data?.content.length === 0 && page === 0 ? (
        <StatusMessage kind="empty">No branches are available yet.</StatusMessage>
      ) : null}
      {branches.data ? (
        <ul className="divide-y divide-[var(--line)] border-y border-[var(--line)]">
          {branches.data.content.map((branch) => (
            <li key={branch.branchId}>
              <Link href={`/branches/${branch.branchId}`} className="grid gap-2 py-5 md:grid-cols-[1.2fr_1fr_auto] md:items-baseline">
                <span className="font-serif text-2xl">{branch.branchName}</span>
                <span className="text-sm text-[var(--muted)]">{branch.address}</span>
                <span className="text-sm">
                  {branch.openTime.slice(0, 5)}–{branch.closeTime.slice(0, 5)} · {occupancyLabel(branch.occupancyLevel, branch.active)}
                  <span className="mt-1 block text-[var(--clay)]">{branch.active ? "View menu and order" : "Paused"}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      {branches.data ? (
        <Pager
          page={branches.data.number}
          totalPages={branches.data.totalPages}
          first={branches.data.first}
          last={branches.data.last}
          onPage={setPage}
        />
      ) : null}
    </section>
  );
}
