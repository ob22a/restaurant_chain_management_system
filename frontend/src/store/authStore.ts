"use client";

import { create } from "zustand";
import { apiRequest } from "@/lib/api";
import { AuthResponse, AuthUser, UserRole } from "@/lib/types";

type SessionStatus = "checking" | "guest" | "signedIn";

interface AuthState {
  user: AuthUser | null;
  status: SessionStatus;
  hydrate: () => Promise<void>;
  login: (email: string, password: string) => Promise<AuthUser>;
  register: (email: string, password: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
}

export function homeForRole(role: UserRole): string {
  if (role === "ADMIN") {
    return "/admin";
  }
  if (role === "STAFF") {
    return "/staff";
  }
  if (role === "DRIVER") {
    return "/driver";
  }
  return "/branches";
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  status: "checking",
  hydrate: async () => {
    try {
      const user = await apiRequest<AuthUser>("/api/v1/auth/me");
      set({ user, status: "signedIn" });
    } catch {
      set({ user: null, status: "guest" });
    }
  },
  login: async (email, password) => {
    const response = await apiRequest<AuthResponse>("/api/v1/auth/login", {
      method: "POST",
      skipRefresh: true,
      body: JSON.stringify({ email, password }),
    });
    set({ user: response.user, status: "signedIn" });
    return response.user;
  },
  register: async (email, password) => {
    const response = await apiRequest<AuthResponse>("/api/v1/auth/register", {
      method: "POST",
      skipRefresh: true,
      body: JSON.stringify({ email, password }),
    });
    set({ user: response.user, status: "signedIn" });
    return response.user;
  },
  logout: async () => {
    try {
      await apiRequest<void>("/api/v1/auth/logout", {
        method: "POST",
        body: JSON.stringify({}),
      });
    } finally {
      set({ user: null, status: "guest" });
    }
  },
}));
