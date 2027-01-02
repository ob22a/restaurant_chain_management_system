"use client";

import { FormEvent, useEffect, useReducer, useRef } from "react";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/PageHeader";
import { RequireAuth } from "@/components/RequireAuth";
import { StatusMessage } from "@/components/StatusMessage";
import { useResource } from "@/hooks/useResource";
import { apiRequest, ApiError, formatEtb, newIdempotencyKey } from "@/lib/api";
import { MenuItem, Order, SavedAddress } from "@/lib/types";
import { useCartStore } from "@/store/cartStore";

type CheckoutState = {
  fulfillmentType: "PICKUP" | "DELIVERY";
  savedAddressId: number | "";
  submitting: boolean;
  error: string | null;
};

type CheckoutAction =
  | { type: "fulfillment"; value: "PICKUP" | "DELIVERY" }
  | { type: "address"; value: number | "" }
  | { type: "submit" }
  | { type: "fail"; error: string }
  | { type: "done" };

function checkoutReducer(state: CheckoutState, action: CheckoutAction): CheckoutState {
  switch (action.type) {
    case "fulfillment":
      return { ...state, fulfillmentType: action.value };
    case "address":
      return { ...state, savedAddressId: action.value };
    case "submit":
      return { ...state, submitting: true, error: null };
    case "fail":
      return { ...state, submitting: false, error: action.error };
    case "done":
      return { ...state, submitting: false };
  }
}

export default function CheckoutPage() {
  return (
    <RequireAuth roles={["CUSTOMER"]}>
      <CheckoutForm />
    </RequireAuth>
  );
}

function CheckoutForm() {
  const router = useRouter();
  const cart = useCartStore();
  const syncFromMenu = useCartStore((state) => state.syncFromMenu);
  const addresses = useResource(() => apiRequest<SavedAddress[]>("/api/v1/customers/me/addresses"), []);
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
  const [state, dispatch] = useReducer(checkoutReducer, {
    fulfillmentType: "PICKUP",
    savedAddressId: "",
    submitting: false,
    error: null,
  });
  const idempotencyKey = useRef(newIdempotencyKey());
  const cartKey = `${cart.branchId}:${cart.items.map((item) => `${item.foodItemId}x${item.quantity}`).join(",")}:${state.fulfillmentType}:${state.savedAddressId}`;

  useEffect(() => {
    idempotencyKey.current = newIdempotencyKey();
  }, [cartKey]);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    dispatch({ type: "submit" });
    try {
      const order = await apiRequest<Order>("/api/v1/orders", {
        method: "POST",
        idempotencyKey: idempotencyKey.current,
        body: JSON.stringify({
          branchId: cart.branchId,
          fulfillmentType: state.fulfillmentType,
          savedAddressId: state.fulfillmentType === "DELIVERY" && state.savedAddressId !== "" ? state.savedAddressId : null,
          items: cart.items.map((item) => ({ foodItemId: item.foodItemId, quantity: item.quantity })),
        }),
      });
      dispatch({ type: "done" });
      router.push(`/orders/${order.id}`);
      cart.clear();
    } catch (error) {
      dispatch({
        type: "fail",
        error: error instanceof ApiError ? error.message : "Could not place the order.",
      });
    }
  };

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
    return <StatusMessage kind="empty">Your order is empty. Add dishes from a branch menu first.</StatusMessage>;
  }

  return (
    <form className="max-w-xl space-y-6" onSubmit={onSubmit}>
      <PageHeader eyebrow={cart.branchName} title="Checkout" description="The kitchen starts after payment is received." />
      <ul className="divide-y divide-[var(--line)] border-y border-[var(--line)] text-sm">
        {cart.items.map((item) => (
          <li key={item.foodItemId} className="flex justify-between py-3">
            <span>
              {item.quantity} × {item.name}
            </span>
            <span>{formatEtb(item.price * item.quantity)}</span>
          </li>
        ))}
      </ul>
      <p>Subtotal {formatEtb(cart.subtotal())}</p>
      <p className="text-sm text-[var(--muted)]">
        Prices come from the current branch menu. A delivery fee is added when a delivery order is placed.
      </p>
      <label className="block text-sm">
        Fulfillment
        <select
          className="field mt-2"
          value={state.fulfillmentType}
          onChange={(event) => dispatch({ type: "fulfillment", value: event.target.value as "PICKUP" | "DELIVERY" })}
        >
          <option value="PICKUP">Pickup</option>
          <option value="DELIVERY">Delivery</option>
        </select>
      </label>
      {state.fulfillmentType === "DELIVERY" ? (
        addresses.status === "loading" ? (
          <StatusMessage kind="loading">Loading saved addresses...</StatusMessage>
        ) : addresses.status === "error" ? (
          <StatusMessage kind="error">{addresses.error}</StatusMessage>
        ) : (addresses.data ?? []).length === 0 ? (
          <StatusMessage kind="empty">Save a delivery address on the account page before ordering delivery.</StatusMessage>
        ) : (
          <label className="block text-sm">
            Saved address
            <select
              className="field mt-2"
              value={state.savedAddressId}
              onChange={(event) => dispatch({ type: "address", value: Number(event.target.value) })}
              required
            >
              <option value="">Choose an address</option>
              {(addresses.data ?? []).map((address) => (
                <option key={address.id} value={address.id}>
                  {address.label}: {address.streetAddress}
                </option>
              ))}
            </select>
          </label>
        )
      ) : null}
      {state.error ? <StatusMessage kind="error">{state.error}</StatusMessage> : null}
      <button
        type="submit"
        disabled={
          state.submitting ||
          (state.fulfillmentType === "DELIVERY" && (addresses.status !== "ready" || (addresses.data ?? []).length === 0 || state.savedAddressId === ""))
        }
        className="bg-[var(--ink)] px-5 py-2 text-sm text-[var(--paper)] disabled:opacity-60"
      >
        {state.submitting ? "Placing order..." : "Place order"}
      </button>
      {state.submitting ? <StatusMessage kind="loading">Placing order...</StatusMessage> : null}
    </form>
  );
}
