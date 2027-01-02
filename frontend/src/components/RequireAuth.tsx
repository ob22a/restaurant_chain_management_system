"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { homeForRole, useAuthStore } from "@/store/authStore";
import { UserRole } from "@/lib/types";
import { StatusMessage } from "@/components/StatusMessage";

export function RequireAuth({
  roles,
  children,
}: {
  roles?: UserRole[];
  children: React.ReactNode;
}) {
  const user = useAuthStore((state) => state.user);
  const status = useAuthStore((state) => state.status);
  const router = useRouter();

  useEffect(() => {
    if (status === "checking") {
      return;
    }
    if (status === "guest") {
      router.replace("/login");
      return;
    }
    if (user && roles && !roles.includes(user.role)) {
      router.replace(homeForRole(user.role));
    }
  }, [status, user, roles, router]);

  if (status === "checking") {
    return <StatusMessage kind="loading">Checking your session...</StatusMessage>;
  }
  if (!user || (roles && !roles.includes(user.role))) {
    return <StatusMessage kind="loading">Redirecting...</StatusMessage>;
  }
  return <>{children}</>;
}
