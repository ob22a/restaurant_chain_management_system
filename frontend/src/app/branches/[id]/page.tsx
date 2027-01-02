"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { QuantityStepper } from "@/components/QuantityStepper";
import { StatusMessage } from "@/components/StatusMessage";
import { useResource } from "@/hooks/useResource";
import { apiRequest, formatEtb } from "@/lib/api";
import { occupancyLabel } from "@/lib/labels";
import { Branch, MenuItem } from "@/lib/types";
import { useAuthStore } from "@/store/authStore";
import { useCartStore } from "@/store/cartStore";

const FALLBACK_IMAGE = "/foods/beyaynetu.jpg";

export default function BranchMenuPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const status = useAuthStore((state) => state.status);
  const cart = useCartStore();
  const syncFromMenu = useCartStore((state) => state.syncFromMenu);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [vegetarianOnly, setVegetarianOnly] = useState(false);

  const page = useResource(async () => {
    const [branch, menu] = await Promise.all([
      apiRequest<Branch>(`/api/v1/branches/${params.id}`),
      apiRequest<MenuItem[]>(`/api/v1/branches/${params.id}/menu`),
    ]);
    return { branch, menu };
  }, [params.id]);

  const categories = useMemo(() => {
    const names = Array.from(new Set((page.data?.menu ?? []).map((item) => item.categoryName)));
    return ["All", ...names];
  }, [page.data]);

  useEffect(() => {
    if (page.data && cart.branchId === page.data.branch.branchId && cart.items.length > 0) {
      syncFromMenu(page.data.menu);
    }
  }, [page.data, cart.branchId, cart.items.length, syncFromMenu]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (page.data?.menu ?? []).filter((item) => {
      if (vegetarianOnly && !item.vegetarian) {
        return false;
      }
      if (category !== "All" && item.categoryName !== category) {
        return false;
      }
      if (!needle) {
        return true;
      }
      return `${item.name} ${item.description} ${item.categoryName}`.toLowerCase().includes(needle);
    });
  }, [page.data, query, category, vegetarianOnly]);

  const grouped = useMemo(() => {
    return visible.reduce<Record<string, MenuItem[]>>((groups, item) => {
      groups[item.categoryName] = groups[item.categoryName] ? [...groups[item.categoryName], item] : [item];
      return groups;
    }, {});
  }, [visible]);

  if (page.status === "loading" && !page.data) {
    return <StatusMessage kind="loading">Loading menu...</StatusMessage>;
  }
  if (page.status === "error") {
    return <StatusMessage kind="error">{page.error}</StatusMessage>;
  }
  if (!page.data) {
    return <StatusMessage kind="empty">This branch was not found.</StatusMessage>;
  }

  const { branch, menu } = page.data;
  const orderCount = cart.items.reduce((sum, item) => sum + item.quantity, 0);
  const sameBranchOrder = orderCount > 0 && cart.branchId === branch.branchId;
  const canOrder = user?.role === "CUSTOMER" && branch.active;

  const addDish = (item: MenuItem) => {
    if (status === "guest") {
      router.push("/login");
      return;
    }
    if (!canOrder || !item.available) {
      return;
    }
    if (cart.items.length > 0 && cart.branchId !== branch.branchId) {
      const replace = window.confirm(
        `Your order is from ${cart.branchName}. Start a new order from ${branch.branchName}?`
      );
      if (!replace) {
        return;
      }
    }
    cart.addItem(branch.branchId, branch.branchName, {
      foodItemId: item.foodItemId,
      name: item.name,
      price: item.price,
      imageUrl: item.imageUrl,
    });
  };

  return (
    <section>
      <PageHeader
        eyebrow={branch.address}
        title={branch.branchName}
        description={`${branch.openTime.slice(0, 5)}–${branch.closeTime.slice(0, 5)} · ${occupancyLabel(branch.occupancyLevel, branch.active)}`}
      />
      {!branch.active ? <StatusMessage kind="empty">This branch is paused and is not taking orders.</StatusMessage> : null}
      {user && user.role !== "CUSTOMER" ? (
        <p className="mb-6 text-sm text-[var(--muted)]">Kitchen and driver accounts can browse the menu. Customer accounts place orders.</p>
      ) : null}

      <div className="mb-6 flex flex-col gap-4">
        <div className="flex flex-wrap gap-2">
          {categories.map((name) => (
            <button
              key={name}
              type="button"
              className={category === name ? "chip chip-active" : "chip"}
              onClick={() => setCategory(name)}
            >
              {name}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search dishes"
            className="field min-w-56 flex-1 text-sm"
          />
          <button
            type="button"
            className={vegetarianOnly ? "chip chip-active" : "chip"}
            onClick={() => setVegetarianOnly((value) => !value)}
          >
            Fasting / vegetarian
          </button>
        </div>
      </div>

      {menu.length === 0 ? <StatusMessage kind="empty">This branch has no menu items yet.</StatusMessage> : null}
      {visible.length === 0 && menu.length > 0 ? (
        <StatusMessage kind="empty">No dishes match this search or filter.</StatusMessage>
      ) : null}

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_17rem]">
        <div className="space-y-10">
          {Object.entries(grouped).map(([categoryName, items]) => (
            <section key={categoryName}>
              <h2 className="font-serif text-2xl">{categoryName}</h2>
              <div className="mt-4 grid gap-5 sm:grid-cols-2">
                {items.map((item) => {
                  const quantity = sameBranchOrder
                    ? cart.items.find((entry) => entry.foodItemId === item.foodItemId)?.quantity ?? 0
                    : 0;
                  return (
                    <article key={item.foodItemId} className="dish-card">
                      <div className="dish-photo relative">
                        <img src={item.imageUrl || FALLBACK_IMAGE} alt={item.name} />
                        <div className="absolute left-3 top-3 flex gap-1.5 text-[10px] uppercase tracking-wide">
                          {item.vegetarian ? <span className="bg-[var(--leaf)] px-2 py-0.5 text-[var(--paper)]">Vegetarian</span> : null}
                          {item.spicy ? <span className="bg-[var(--clay)] px-2 py-0.5 text-[var(--paper)]">Spicy</span> : null}
                          {!item.available ? <span className="bg-[var(--ink)] px-2 py-0.5 text-[var(--paper)]">Unavailable</span> : null}
                        </div>
                      </div>
                      <div className="space-y-3 p-4">
                        <div className="flex items-start justify-between gap-3">
                          <h3 className="font-serif text-xl leading-tight">{item.name}</h3>
                          <p className="shrink-0 text-sm">{formatEtb(item.price)}</p>
                        </div>
                        <p className="text-sm leading-6 text-[var(--muted)]">{item.description}</p>
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-xs text-[var(--gold)]">{item.prepTimeMinutes} min</span>
                          {branch.active && item.available && (status === "guest" || canOrder) ? (
                            quantity === 0 ? (
                              <button type="button" className="order-button" onClick={() => addDish(item)}>
                                {status === "guest" ? "Sign in to order" : "Add to order"}
                              </button>
                            ) : (
                              <QuantityStepper
                                quantity={quantity}
                                onChange={(next) => cart.setQuantity(item.foodItemId, next)}
                              />
                            )
                          ) : !item.available || !branch.active ? (
                            <span className="text-xs text-[var(--muted)]">Not available</span>
                          ) : null}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </div>

        <aside className="hidden lg:sticky lg:top-6 lg:block lg:self-start">
          <div className="border border-[var(--line)] bg-[var(--paper)] p-5">
            <h2 className="font-serif text-2xl">Your order</h2>
            <p className="mt-1 text-sm text-[var(--muted)]">
              {sameBranchOrder ? cart.branchName : "Add dishes from this kitchen."}
            </p>
            {sameBranchOrder ? (
              <ul className="mt-4 space-y-3 text-sm">
                {cart.items.map((item) => (
                  <li key={item.foodItemId} className="flex justify-between gap-3">
                    <span>
                      {item.quantity} × {item.name}
                    </span>
                    <span>{formatEtb(item.price * item.quantity)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-4 text-sm text-[var(--muted)]">Nothing added yet.</p>
            )}
            <p className="mt-4 text-sm">Subtotal {formatEtb(sameBranchOrder ? cart.subtotal() : 0)}</p>
            {sameBranchOrder ? (
              <Link href="/order" className="order-button mt-4 inline-block">
                Review your order
              </Link>
            ) : (
              <p className="mt-4 text-xs text-[var(--muted)]">Use Add to order on a dish to start.</p>
            )}
          </div>
        </aside>
      </div>

      {sameBranchOrder ? (
        <div className="fixed inset-x-0 bottom-0 border-t border-[var(--line)] bg-[var(--paper)] px-5 py-3 lg:hidden">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-4">
            <span className="text-sm">
              {orderCount} {orderCount === 1 ? "dish" : "dishes"} · {formatEtb(cart.subtotal())}
            </span>
            <Link href="/order" className="order-button">
              Review your order
            </Link>
          </div>
        </div>
      ) : null}
    </section>
  );
}
