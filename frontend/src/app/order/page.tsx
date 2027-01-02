"use client";

import Link from "next/link";
import { useEffect } from "react";
import { PageHeader } from "@/components/PageHeader";
import { QuantityStepper } from "@/components/QuantityStepper";
import { StatusMessage } from "@/components/StatusMessage";
import { useResource } from "@/hooks/useResource";
import { apiRequest, formatEtb } from "@/lib/api";
import { MenuItem } from "@/lib/types";
import { useCartStore } from "@/store/cartStore";

export default function OrderPage() {
  const cart = useCartStore();
  const syncFromMenu = useCartStore((state) => state.syncFromMenu);
  const menu = useResource(
    () =>
      cart.hydrated && cart.branchId
        ? apiRequest<MenuItem[]>(`/api/v1/branches/${cart.branchId}/menu`)
        : Promise.resolve([] as MenuItem[]),
    [cart.hydrated, cart.branchId]
  );

  useEffect(() => {
    if (menu.data && cart.items.length > 0) {
      syncFromMenu(menu.data);
    }
  }, [menu.data, cart.items.length, syncFromMenu]);

  if (!cart.hydrated) {
    return <StatusMessage kind="loading">Loading your order...</StatusMessage>;
  }

  if (cart.items.length > 0 && menu.status === "loading" && !menu.data) {
    return <StatusMessage kind="loading">Checking current menu prices...</StatusMessage>;
  }

  if (menu.status === "error") {
    return <StatusMessage kind="error">{menu.error}</StatusMessage>;
  }

  if (cart.items.length === 0) {
    return (
      <section>
        <PageHeader title="Your order" description="Add dishes from a branch menu." />
        <StatusMessage kind="empty">You have not added any dishes yet.</StatusMessage>
        <Link href="/branches" className="order-button mt-6 inline-block">
          Choose a branch
        </Link>
      </section>
    );
  }

  return (
    <section>
      <PageHeader eyebrow={cart.branchName} title="Your order" description="Change quantities, then continue to checkout." />
      <ul className="divide-y divide-[var(--line)] border-y border-[var(--line)]">
        {cart.items.map((item) => (
          <li key={item.foodItemId} className="flex flex-wrap items-center justify-between gap-4 py-4">
            <div className="flex items-center gap-4">
              <img
                src={item.imageUrl || "/foods/beyaynetu.jpg"}
                alt=""
                className="h-16 w-20 object-cover"
              />
              <div>
                <p className="font-medium">{item.name}</p>
                <p className="text-sm text-[var(--muted)]">{formatEtb(item.price)}</p>
              </div>
            </div>
            <div className="flex items-center gap-3 text-sm">
              <QuantityStepper
                quantity={item.quantity}
                onChange={(quantity) => cart.setQuantity(item.foodItemId, quantity)}
              />
              <button type="button" className="text-[var(--clay)]" onClick={() => cart.removeItem(item.foodItemId)}>
                Remove
              </button>
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
        <p>Subtotal {formatEtb(cart.subtotal())}</p>
        <div className="flex gap-3">
          <Link href={`/branches/${cart.branchId}`} className="chip">
            Add more dishes
          </Link>
          <Link href="/checkout" className="order-button">
            Checkout
          </Link>
        </div>
      </div>
    </section>
  );
}
