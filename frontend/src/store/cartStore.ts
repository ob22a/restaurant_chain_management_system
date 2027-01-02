"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { CartItem, CartState, MenuItem } from "@/lib/types";

interface CartStore extends CartState {
  hydrated: boolean;
  markHydrated: () => void;
  addItem: (branchId: number, branchName: string, item: Omit<CartItem, "quantity">) => void;
  syncFromMenu: (menu: MenuItem[]) => void;
  setQuantity: (foodItemId: number, quantity: number) => void;
  removeItem: (foodItemId: number) => void;
  clear: () => void;
  itemCount: () => number;
  subtotal: () => number;
}

const emptyCart: CartState = {
  branchId: 0,
  branchName: "",
  items: [],
};

export const useCartStore = create<CartStore>()(
  persist(
    (set, get) => ({
      ...emptyCart,
      hydrated: false,
      markHydrated: () => set({ hydrated: true }),
      addItem: (branchId, branchName, item) => {
        const current = get();
        const sameBranch = current.branchId === branchId && current.items.length > 0;
        const items = sameBranch
          ? current.items.map((entry) =>
              entry.foodItemId === item.foodItemId ? { ...entry, quantity: entry.quantity + 1 } : entry
            )
          : [];
        if (!items.some((entry) => entry.foodItemId === item.foodItemId)) {
          items.push({ ...item, quantity: 1 });
        }
        set({ branchId, branchName, items });
      },
      syncFromMenu: (menu) => {
        const live = new Map(menu.map((item) => [item.foodItemId, item]));
        const items = get().items.flatMap((item) => {
          const current = live.get(item.foodItemId);
          if (!current || !current.available) {
            return [];
          }
          return [{ ...item, name: current.name, price: current.price, imageUrl: current.imageUrl }];
        });
        if (items.length === 0) {
          set(emptyCart);
          return;
        }
        set({ items });
      },
      setQuantity: (foodItemId, quantity) => {
        if (quantity <= 0) {
          get().removeItem(foodItemId);
          return;
        }
        set({
          items: get().items.map((item) =>
            item.foodItemId === foodItemId ? { ...item, quantity } : item
          ),
        });
      },
      removeItem: (foodItemId) => {
        const items = get().items.filter((item) => item.foodItemId !== foodItemId);
        if (items.length === 0) {
          set(emptyCart);
          return;
        }
        set({ items });
      },
      clear: () => set(emptyCart),
      itemCount: () => get().items.reduce((sum, item) => sum + item.quantity, 0),
      subtotal: () => get().items.reduce((sum, item) => sum + item.price * item.quantity, 0),
    }),
    {
      name: "ferfer-tera-cart",
      skipHydration: true,
    }
  )
);
