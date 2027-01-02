"use client";

import dynamic from "next/dynamic";
import { FormEvent, useEffect, useReducer } from "react";
import { PageHeader } from "@/components/PageHeader";
import { RequireAuth } from "@/components/RequireAuth";
import { StatusMessage } from "@/components/StatusMessage";
import type { PickedPlace } from "@/components/LocationPicker";
import { useResource } from "@/hooks/useResource";
import { apiRequest, ApiError } from "@/lib/api";
import { Profile, SavedAddress } from "@/lib/types";

const LocationPicker = dynamic(() => import("@/components/LocationPicker").then((module) => module.LocationPicker), {
  ssr: false,
  loading: () => <StatusMessage kind="loading">Loading map...</StatusMessage>,
});

type AccountState = {
  fullName: string;
  phone: string;
  editingId: number | null;
  label: string;
  streetAddress: string;
  subCity: string;
  latitude: number | null;
  longitude: number | null;
  defaultAddress: boolean;
  savingProfile: boolean;
  savingAddress: boolean;
  error: string | null;
  notice: string | null;
};

type AccountAction =
  | { type: "hydrate"; profile: Profile }
  | { type: "field"; field: "fullName" | "phone" | "label" | "streetAddress" | "subCity"; value: string }
  | { type: "place"; place: PickedPlace }
  | { type: "toggleDefault" }
  | { type: "edit"; address: SavedAddress }
  | { type: "cancelEdit" }
  | { type: "savingProfile" }
  | { type: "savingAddress" }
  | { type: "fail"; error: string }
  | { type: "notice"; notice: string }
  | { type: "addressSaved"; notice: string };

const emptyAddress = {
  editingId: null as number | null,
  label: "Home",
  streetAddress: "",
  subCity: "Bole",
  latitude: null as number | null,
  longitude: null as number | null,
  defaultAddress: false,
};

function accountReducer(state: AccountState, action: AccountAction): AccountState {
  switch (action.type) {
    case "hydrate":
      return {
        ...state,
        fullName: action.profile.fullName ?? "",
        phone: action.profile.phone ?? "",
      };
    case "field":
      return { ...state, [action.field]: action.value };
    case "place":
      return {
        ...state,
        latitude: action.place.latitude,
        longitude: action.place.longitude,
        streetAddress: action.place.streetAddress || state.streetAddress,
        subCity: action.place.subCity || state.subCity,
        error: null,
      };
    case "toggleDefault":
      return { ...state, defaultAddress: !state.defaultAddress };
    case "edit":
      return {
        ...state,
        editingId: action.address.id,
        label: action.address.label,
        streetAddress: action.address.streetAddress,
        subCity: action.address.subCity,
        latitude: action.address.latitude,
        longitude: action.address.longitude,
        defaultAddress: action.address.defaultAddress,
        error: null,
        notice: null,
      };
    case "cancelEdit":
      return { ...state, ...emptyAddress, error: null, notice: null };
    case "savingProfile":
      return { ...state, savingProfile: true, error: null, notice: null };
    case "savingAddress":
      return { ...state, savingAddress: true, error: null, notice: null };
    case "fail":
      return { ...state, savingProfile: false, savingAddress: false, error: action.error, notice: null };
    case "notice":
      return { ...state, savingProfile: false, savingAddress: false, notice: action.notice, error: null };
    case "addressSaved":
      return {
        ...state,
        ...emptyAddress,
        savingAddress: false,
        notice: action.notice,
        error: null,
      };
  }
}

export default function AccountPage() {
  return (
    <RequireAuth roles={["CUSTOMER"]}>
      <AccountForm />
    </RequireAuth>
  );
}

function AccountForm() {
  const account = useResource(async () => {
    const [profile, addresses] = await Promise.all([
      apiRequest<Profile>("/api/v1/customers/me"),
      apiRequest<SavedAddress[]>("/api/v1/customers/me/addresses"),
    ]);
    return { profile, addresses };
  }, []);
  const [state, dispatch] = useReducer(accountReducer, {
    fullName: "",
    phone: "",
    ...emptyAddress,
    savingProfile: false,
    savingAddress: false,
    error: null,
    notice: null,
  });

  useEffect(() => {
    if (account.data?.profile) {
      dispatch({ type: "hydrate", profile: account.data.profile });
    }
  }, [account.data]);

  const saveProfile = async (event: FormEvent) => {
    event.preventDefault();
    dispatch({ type: "savingProfile" });
    try {
      await apiRequest<Profile>("/api/v1/customers/me", {
        method: "PUT",
        body: JSON.stringify({ fullName: state.fullName, phone: state.phone }),
      });
      dispatch({ type: "notice", notice: "Profile saved." });
      await account.reload();
    } catch (error) {
      dispatch({ type: "fail", error: error instanceof ApiError ? error.message : "Could not save the profile." });
    }
  };

  const saveAddress = async (event: FormEvent) => {
    event.preventDefault();
    if (state.latitude == null || state.longitude == null) {
      dispatch({ type: "fail", error: "Choose a map point or share your current location before saving." });
      return;
    }
    dispatch({ type: "savingAddress" });
    const body = {
      label: state.label,
      streetAddress: state.streetAddress,
      subCity: state.subCity,
      latitude: state.latitude,
      longitude: state.longitude,
      defaultAddress: state.editingId == null ? (account.data?.addresses.length ?? 0) === 0 || state.defaultAddress : state.defaultAddress,
    };
    try {
      if (state.editingId == null) {
        await apiRequest<SavedAddress>("/api/v1/customers/me/addresses", {
          method: "POST",
          body: JSON.stringify(body),
        });
        dispatch({ type: "addressSaved", notice: "Address saved." });
      } else {
        await apiRequest<SavedAddress>(`/api/v1/customers/me/addresses/${state.editingId}`, {
          method: "PUT",
          body: JSON.stringify(body),
        });
        dispatch({ type: "addressSaved", notice: "Address updated." });
      }
      await account.reload();
    } catch (error) {
      dispatch({ type: "fail", error: error instanceof ApiError ? error.message : "Could not save the address." });
    }
  };

  const deleteAddress = async (address: SavedAddress) => {
    if (!window.confirm(`Delete ${address.label}?`)) {
      return;
    }
    dispatch({ type: "savingAddress" });
    try {
      await apiRequest<void>(`/api/v1/customers/me/addresses/${address.id}`, { method: "DELETE" });
      dispatch({ type: "addressSaved", notice: "Address deleted." });
      await account.reload();
    } catch (error) {
      dispatch({ type: "fail", error: error instanceof ApiError ? error.message : "Could not delete the address." });
    }
  };

  if (account.status === "loading" && !account.data) {
    return <StatusMessage kind="loading">Loading account...</StatusMessage>;
  }
  if (account.status === "error") {
    return <StatusMessage kind="error">{account.error}</StatusMessage>;
  }

  return (
    <section className="grid gap-12 lg:grid-cols-2">
      <form className="space-y-4" onSubmit={saveProfile}>
        <PageHeader title="Profile" description="Name and phone are used for pickup and delivery." />
        <label className="block text-sm">
          Full name
          <input className="field mt-2" value={state.fullName} onChange={(event) => dispatch({ type: "field", field: "fullName", value: event.target.value })} required />
        </label>
        <label className="block text-sm">
          Phone
          <input className="field mt-2" value={state.phone} onChange={(event) => dispatch({ type: "field", field: "phone", value: event.target.value })} required />
        </label>
        <button type="submit" disabled={state.savingProfile} className="bg-[var(--ink)] px-4 py-2 text-sm text-[var(--paper)] disabled:opacity-60">
          {state.savingProfile ? "Saving profile..." : "Save profile"}
        </button>
        {state.savingProfile ? <StatusMessage kind="loading">Saving profile...</StatusMessage> : null}
      </form>
      <div>
        <h2 className="font-serif text-2xl">Saved addresses</h2>
        <p className="mt-2 text-sm text-[var(--muted)]">
          Delivery needs a real map point. Share your location or click the map, then save the address.
        </p>
        <form className="mt-4 space-y-3" onSubmit={saveAddress}>
          <input className="field" value={state.label} onChange={(event) => dispatch({ type: "field", field: "label", value: event.target.value })} placeholder="Label" required />
          <input className="field" value={state.streetAddress} onChange={(event) => dispatch({ type: "field", field: "streetAddress", value: event.target.value })} placeholder="Street address" required />
          <input className="field" value={state.subCity} onChange={(event) => dispatch({ type: "field", field: "subCity", value: event.target.value })} placeholder="Sub-city" required />
          <LocationPicker
            latitude={state.latitude}
            longitude={state.longitude}
            onPick={(place) => dispatch({ type: "place", place })}
          />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={state.defaultAddress} onChange={() => dispatch({ type: "toggleDefault" })} />
            Default delivery address
          </label>
          <div className="flex flex-wrap gap-4">
            <button type="submit" disabled={state.savingAddress} className="text-sm text-[var(--clay)] disabled:opacity-60">
              {state.savingAddress ? "Saving address..." : state.editingId == null ? "Add address" : "Save address"}
            </button>
            {state.editingId != null ? (
              <button type="button" className="text-sm" onClick={() => dispatch({ type: "cancelEdit" })}>
                Cancel edit
              </button>
            ) : null}
          </div>
          {state.savingAddress ? <StatusMessage kind="loading">Saving address...</StatusMessage> : null}
        </form>
        {(account.data?.addresses.length ?? 0) === 0 ? (
          <div className="mt-4">
            <StatusMessage kind="empty">No saved addresses yet.</StatusMessage>
          </div>
        ) : (
          <ul className="mt-4 divide-y divide-[var(--line)] border-y border-[var(--line)] text-sm">
            {account.data?.addresses.map((address) => (
              <li key={address.id} className="py-3">
                {address.label}: {address.streetAddress}, {address.subCity}
                {address.defaultAddress ? <span className="ml-2 text-xs text-[var(--muted)]">Default</span> : null}
                <span className="mt-1 block text-xs text-[var(--muted)]">
                  {address.latitude.toFixed(5)}, {address.longitude.toFixed(5)}
                </span>
                <div className="mt-2 flex gap-4">
                  <button type="button" className="text-[var(--clay)]" onClick={() => dispatch({ type: "edit", address })}>
                    Edit
                  </button>
                  <button type="button" onClick={() => void deleteAddress(address)} disabled={state.savingAddress}>
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      {state.error ? <StatusMessage kind="error">{state.error}</StatusMessage> : null}
      {state.notice ? <StatusMessage kind="success">{state.notice}</StatusMessage> : null}
    </section>
  );
}
