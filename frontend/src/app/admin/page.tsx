"use client";

import { FormEvent, useEffect, useMemo, useReducer, useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { RequireAuth } from "@/components/RequireAuth";
import { StatusMessage } from "@/components/StatusMessage";
import { useResource } from "@/hooks/useResource";
import { apiRequest, ApiError, formatEtb } from "@/lib/api";
import { occupancyLabel } from "@/lib/labels";
import { Branch, MenuItem, PageResponse } from "@/lib/types";

type AdminState = {
  branchId: number | null;
  occupancyLevel: Branch["occupancyLevel"];
  active: boolean;
  openTime: string;
  closeTime: string;
  deliveryEnabled: boolean;
  saving: boolean;
  updatingMenu: boolean;
  error: string | null;
  notice: string | null;
};

type AdminAction =
  | { type: "select"; branch: Branch }
  | { type: "field"; field: "occupancyLevel" | "openTime" | "closeTime"; value: string }
  | { type: "toggle"; field: "active" | "deliveryEnabled" }
  | { type: "saving" }
  | { type: "updatingMenu" }
  | { type: "saved"; notice: string }
  | { type: "fail"; error: string };

function adminReducer(state: AdminState, action: AdminAction): AdminState {
  switch (action.type) {
    case "select":
      return {
        ...state,
        branchId: action.branch.branchId,
        occupancyLevel: action.branch.occupancyLevel,
        active: action.branch.active,
        openTime: action.branch.openTime.slice(0, 5),
        closeTime: action.branch.closeTime.slice(0, 5),
        deliveryEnabled: action.branch.deliveryEnabled,
        error: null,
        notice: null,
      };
    case "field":
      return { ...state, [action.field]: action.value };
    case "toggle":
      return { ...state, [action.field]: !state[action.field] };
    case "saving":
      return { ...state, saving: true, error: null, notice: null };
    case "updatingMenu":
      return { ...state, updatingMenu: true, error: null, notice: null };
    case "saved":
      return { ...state, saving: false, updatingMenu: false, notice: action.notice };
    case "fail":
      return { ...state, saving: false, updatingMenu: false, error: action.error };
  }
}

function toApiTime(value: string): string {
  return value.length === 5 ? `${value}:00` : value;
}

export default function AdminPage() {
  return (
    <RequireAuth roles={["ADMIN"]}>
      <AdminDesk />
    </RequireAuth>
  );
}

function AdminDesk() {
  const branches = useResource(() => apiRequest<PageResponse<Branch>>("/api/v1/branches?size=50"), []);
  const [state, dispatch] = useReducer(adminReducer, {
    branchId: null,
    occupancyLevel: "LOW",
    active: true,
    openTime: "08:00",
    closeTime: "22:00",
    deliveryEnabled: true,
    saving: false,
    updatingMenu: false,
    error: null,
    notice: null,
  });

  useEffect(() => {
    if (!state.branchId && branches.data?.content[0]) {
      dispatch({ type: "select", branch: branches.data.content[0] });
    }
  }, [branches.data, state.branchId]);

  const selected = branches.data?.content.find((branch) => branch.branchId === state.branchId) ?? null;
  const [menuQuery, setMenuQuery] = useState("");
  useEffect(() => {
    setMenuQuery("");
  }, [state.branchId]);
  const menu = useResource(
    () =>
      state.branchId
        ? apiRequest<MenuItem[]>(`/api/v1/branches/${state.branchId}/menu`)
        : Promise.resolve([]),
    [state.branchId]
  );
  const visibleMenu = useMemo(() => {
    const needle = menuQuery.trim().toLowerCase();
    return (menu.data ?? []).filter((item) => {
      if (!needle) {
        return true;
      }
      return `${item.name} ${item.categoryName}`.toLowerCase().includes(needle);
    });
  }, [menu.data, menuQuery]);

  const saveBranch = async (event: FormEvent) => {
    event.preventDefault();
    if (!selected) {
      return;
    }
    dispatch({ type: "saving" });
    try {
      const updated = await apiRequest<Branch>(`/api/v1/branches/${selected.branchId}`, {
        method: "PUT",
        body: JSON.stringify({
          branchName: selected.branchName,
          code: selected.code,
          city: selected.city,
          address: selected.address,
          latitude: selected.latitude,
          longitude: selected.longitude,
          openTime: toApiTime(state.openTime),
          closeTime: toApiTime(state.closeTime),
          active: state.active,
          deliveryEnabled: state.deliveryEnabled,
          dineInEnabled: selected.dineInEnabled,
          occupancyLevel: state.occupancyLevel,
          maxDeliveryRadiusKm: selected.maxDeliveryRadiusKm,
        }),
      });
      dispatch({ type: "select", branch: updated });
      dispatch({ type: "saved", notice: `${updated.branchName} was updated.` });
      await branches.reload();
    } catch (error) {
      dispatch({
        type: "fail",
        error: error instanceof ApiError ? error.message : "Could not update the branch.",
      });
    }
  };

  const updateMenuItem = async (item: MenuItem, available: boolean, price: number) => {
    if (!state.branchId) {
      return;
    }
    dispatch({ type: "updatingMenu" });
    try {
      await apiRequest(`/api/v1/branches/${state.branchId}/menu/${item.foodItemId}`, {
        method: "PUT",
        body: JSON.stringify({ branchPrice: price, available }),
      });
      dispatch({ type: "saved", notice: `${item.name} was updated.` });
      await menu.reload();
    } catch (error) {
      dispatch({
        type: "fail",
        error: error instanceof ApiError ? error.message : "Could not update the menu item.",
      });
    }
  };

  if (branches.status === "loading" && !branches.data) {
    return <StatusMessage kind="loading">Loading restaurants...</StatusMessage>;
  }
  if (branches.status === "error") {
    return <StatusMessage kind="error">{branches.error}</StatusMessage>;
  }

  return (
    <section className="space-y-10">
      <PageHeader
        title="Admin"
        description="Update branch hours, occupancy, and whether a kitchen is taking orders. Menu prices and availability stay on the selected branch."
      />
      {branches.data?.content.length === 0 ? <StatusMessage kind="empty">No branches are listed yet.</StatusMessage> : null}
      <div className="flex flex-wrap gap-2">
        {(branches.data?.content ?? []).map((branch) => (
          <button
            key={branch.branchId}
            type="button"
            className={`chip ${state.branchId === branch.branchId ? "chip-active" : ""}`}
            onClick={() => dispatch({ type: "select", branch })}
          >
            {branch.branchName.replace("Ferfer Tera ", "")} · {occupancyLabel(branch.occupancyLevel, branch.active)}
          </button>
        ))}
      </div>
      {selected ? (
        <form className="grid max-w-xl gap-4" onSubmit={saveBranch}>
          <h2 className="font-serif text-2xl">{selected.branchName}</h2>
          <p className="text-sm text-[var(--muted)]">{selected.address}</p>
          <label className="block text-sm">
            Occupancy
            <select
              className="field mt-2"
              value={state.occupancyLevel}
              onChange={(event) => dispatch({ type: "field", field: "occupancyLevel", value: event.target.value })}
            >
              <option value="LOW">Quiet</option>
              <option value="MEDIUM">Steady</option>
              <option value="HIGH">Busy</option>
            </select>
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm">
              Opens
              <input
                className="field mt-2"
                type="time"
                value={state.openTime}
                onChange={(event) => dispatch({ type: "field", field: "openTime", value: event.target.value })}
                required
              />
            </label>
            <label className="block text-sm">
              Closes
              <input
                className="field mt-2"
                type="time"
                value={state.closeTime}
                onChange={(event) => dispatch({ type: "field", field: "closeTime", value: event.target.value })}
                required
              />
            </label>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={state.active} onChange={() => dispatch({ type: "toggle", field: "active" })} />
            Taking orders
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={state.deliveryEnabled}
              onChange={() => dispatch({ type: "toggle", field: "deliveryEnabled" })}
            />
            Delivery enabled
          </label>
          {state.error ? <StatusMessage kind="error">{state.error}</StatusMessage> : null}
          {state.saving ? <StatusMessage kind="loading">Saving branch...</StatusMessage> : null}
          {state.notice ? <StatusMessage kind="success">{state.notice}</StatusMessage> : null}
          <button type="submit" disabled={state.saving} className="order-button w-fit disabled:opacity-60">
            {state.saving ? "Saving..." : "Save branch"}
          </button>
        </form>
      ) : null}
      <section>
        <h2 className="font-serif text-2xl">Branch menu</h2>
        <input
          className="field mt-4 max-w-md"
          value={menuQuery}
          onChange={(event) => setMenuQuery(event.target.value)}
          placeholder="Search this branch menu"
          aria-label="Search this branch menu"
        />
        {menu.status === "loading" && !menu.data ? <StatusMessage kind="loading">Loading menu...</StatusMessage> : null}
        {state.updatingMenu ? <StatusMessage kind="loading">Updating the menu...</StatusMessage> : null}
        {menu.status === "error" ? <StatusMessage kind="error">{menu.error}</StatusMessage> : null}
        {menu.status === "ready" && (menu.data ?? []).length === 0 ? (
          <StatusMessage kind="empty">This branch has no menu items yet.</StatusMessage>
        ) : null}
        {menu.data && menu.data.length > 0 && visibleMenu.length === 0 ? (
          <div className="mt-4">
            <StatusMessage kind="empty">No dishes match this search.</StatusMessage>
          </div>
        ) : null}
        {visibleMenu.length > 0 ? (
          <ul className="mt-4 divide-y divide-[var(--line)] border-y border-[var(--line)]">
            {visibleMenu.map((item) => (
              <li key={item.foodItemId} className="grid gap-3 py-4 sm:grid-cols-[1fr_auto_auto] sm:items-center">
                <span>
                  <span className="font-medium">{item.name}</span>
                  <span className="mt-1 block text-sm text-[var(--muted)]">
                    {item.categoryName} · {formatEtb(item.price)}
                    {item.available ? "" : " · Unavailable"}
                  </span>
                </span>
                <label className="flex items-center gap-2 text-sm">
                  Price
                  <input
                    key={`${item.foodItemId}-${item.price}`}
                    className="field-compact"
                    type="number"
                    min="0.01"
                    step="0.01"
                    defaultValue={item.price}
                    onBlur={(event) => {
                      const price = Number(event.target.value);
                      if (price > 0 && price !== item.price) {
                        void updateMenuItem(item, item.available, price);
                      }
                    }}
                  />
                </label>
                <button
                  type="button"
                  className="w-fit text-sm text-[var(--clay)]"
                  onClick={() => void updateMenuItem(item, !item.available, item.price)}
                >
                  {item.available ? "Mark unavailable" : "Mark available"}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </section>
  );
}
