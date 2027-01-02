"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useReducer, useState } from "react";
import { apiRequest } from "@/lib/api";
import { Profile } from "@/lib/types";
import { ChatDock } from "@/components/ChatDock";
import { useAuthStore } from "@/store/authStore";
import { useCartStore } from "@/store/cartStore";

type MenuAction = { type: "toggle" } | { type: "close" };

function menuReducer(open: boolean, action: MenuAction): boolean {
  switch (action.type) {
    case "toggle":
      return !open;
    case "close":
      return false;
  }
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const user = useAuthStore((state) => state.user);
  const status = useAuthStore((state) => state.status);
  const logout = useAuthStore((state) => state.logout);
  const itemCount = useCartStore((state) => state.items.reduce((sum, item) => sum + item.quantity, 0));
  const pathname = usePathname();
  const router = useRouter();
  const [profileName, setProfileName] = useState<string | null>(null);
  const [menuOpen, dispatchMenu] = useReducer(menuReducer, false);

  useEffect(() => {
    dispatchMenu({ type: "close" });
  }, [pathname]);

  useEffect(() => {
    if (user?.role !== "CUSTOMER") {
      setProfileName(null);
      return;
    }
    let cancelled = false;
    apiRequest<Profile>("/api/v1/customers/me")
      .then((profile) => {
        if (!cancelled) {
          setProfileName(profile.fullName);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setProfileName(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  const links = [
    { href: "/branches", label: "Branches", show: true },
    {
      href: "/order",
      label: itemCount ? `Your order (${itemCount})` : "Your order",
      show: !user || user.role === "CUSTOMER",
    },
    { href: "/orders", label: "Orders", show: user?.role === "CUSTOMER" },
    { href: "/payments", label: "Payments", show: user?.role === "CUSTOMER" },
    { href: "/staff", label: "Kitchen", show: user?.role === "STAFF" || user?.role === "ADMIN" },
    { href: "/admin", label: "Admin", show: user?.role === "ADMIN" },
  ];

  const profileHref = user?.role === "CUSTOMER" ? "/account" : user?.role === "DRIVER" ? "/driver" : user?.role === "ADMIN" ? "/admin" : "/staff";
  const profileLabel = profileName || user?.email.split("@")[0] || "Profile";
  const visibleLinks = links.filter((link) => link.show);
  const showProfileLink = !visibleLinks.some((link) => link.href === profileHref);

  const navLinkClass = (href: string) =>
    pathname === href || pathname.startsWith(`${href}/`) ? "text-[var(--clay)]" : "text-[var(--muted)]";

  const sessionLinks =
    status === "checking" ? (
      <span className="text-[var(--muted)]">Session</span>
    ) : status === "signedIn" && user ? (
      <>
        {showProfileLink ? (
          <Link href={profileHref} className={pathname === profileHref ? "text-[var(--clay)]" : "text-[var(--ink)]"}>
            {profileLabel}
          </Link>
        ) : null}
        <button
          type="button"
          className="text-left text-[var(--muted)]"
          onClick={async () => {
            dispatchMenu({ type: "close" });
            await logout();
            router.push("/login");
          }}
        >
          Log out
        </button>
      </>
    ) : (
      <Link href="/login" className="text-[var(--ink)]">
        Sign in
      </Link>
    );

  return (
    <div className="min-h-screen">
      <header className="border-b border-[var(--line)]">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4">
          <Link href="/" className="block shrink-0">
            <span className="font-serif text-3xl leading-none whitespace-nowrap">Ferfer Tera</span>
            <span className="mt-1 block text-[11px] uppercase tracking-[0.2em] text-[var(--gold)]">
              Addis Ababa
            </span>
          </Link>
          <nav className="hidden shrink-0 flex-nowrap items-center gap-x-4 text-sm lg:flex">
            {visibleLinks.map((link) => (
              <Link key={link.href} href={link.href} className={`whitespace-nowrap ${navLinkClass(link.href)}`}>
                {link.label}
              </Link>
            ))}
            {sessionLinks}
          </nav>
          <button
            type="button"
            className="inline-flex h-10 w-10 items-center justify-center border border-[var(--line)] lg:hidden"
            aria-expanded={menuOpen}
            aria-controls="mobile-nav"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            onClick={() => dispatchMenu({ type: "toggle" })}
          >
            <span className="sr-only">{menuOpen ? "Close menu" : "Open menu"}</span>
            {menuOpen ? (
              <span className="relative block h-4 w-4">
                <span className="absolute top-1/2 block h-px w-4 rotate-45 bg-[var(--ink)]" />
                <span className="absolute top-1/2 block h-px w-4 -rotate-45 bg-[var(--ink)]" />
              </span>
            ) : (
              <span className="flex w-4 flex-col gap-1">
                <span className="block h-px bg-[var(--ink)]" />
                <span className="block h-px bg-[var(--ink)]" />
                <span className="block h-px bg-[var(--ink)]" />
              </span>
            )}
          </button>
        </div>
        {menuOpen ? (
          <nav id="mobile-nav" className="border-t border-[var(--line)] px-5 py-4 lg:hidden">
            <div className="mx-auto flex max-w-6xl flex-col gap-3 text-sm">
              {visibleLinks.map((link) => (
                <Link key={link.href} href={link.href} className={navLinkClass(link.href)}>
                  {link.label}
                </Link>
              ))}
              {sessionLinks}
            </div>
          </nav>
        ) : null}
      </header>
      <main className="mx-auto max-w-6xl px-5 py-10 pb-24">{children}</main>
      <ChatDock />
      <footer className="border-t border-[var(--line)]">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-5 py-6 text-xs text-[var(--muted)] sm:flex-row sm:justify-between">
          <span>Ferfer Tera Restaurant</span>
          <span>Pickup and delivery across Addis Ababa</span>
        </div>
      </footer>
    </div>
  );
}
