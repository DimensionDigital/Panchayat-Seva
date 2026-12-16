"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "../lib/api";

const LINKS = [
  ["/", "Overview"],
  ["/citizens", "Citizens"],
  ["/grievances", "Grievances"],
  ["/notifications", "Notifications"],
  ["/audit", "Audit"],
  ["/services", "Services"],
  ["/recipients", "Test recipients"],
  ["/health", "WhatsApp health"],
];

type Me = { username: string; role: string; displayName: string; canMutate: boolean };

export function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);

  useEffect(() => {
    api<Me>("/admin/me")
      .then(setMe)
      .catch(() => undefined);
  }, []);

  async function logout() {
    await api("/admin/logout", { method: "POST" });
    router.replace("/login");
  }

  return (
    <div className="min-h-screen md:grid md:grid-cols-[240px_1fr]">
      <aside className="bg-pine-dark text-white">
        <div className="px-5 py-6">
          <p className="text-xs uppercase tracking-[0.16em] text-white/70">Pilot environment</p>
          <h1 className="mt-2 text-xl font-semibold">Panchayat Seva</h1>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-3 pb-4 md:block md:px-3">
          {LINKS.map(([href, label]) => {
            const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                className={`block whitespace-nowrap rounded px-3 py-2 text-sm ${active ? "bg-white/15" : "text-white/80 hover:bg-white/10"}`}
              >
                {label}
              </Link>
            );
          })}
        </nav>
      </aside>
      <div>
        <header className="flex items-center justify-between border-b border-line bg-card px-5 py-3">
          <p className="text-sm">Pilot records. This console is not a government system.</p>
          <div className="flex items-center gap-3 text-sm">
            <span>{me ? `${me.displayName} · ${me.role === "demo_admin" ? "Administrator" : me.role.replaceAll("_", " ")}` : "Checking session"}</span>
            <button className="rounded border border-line px-3 py-1" onClick={() => void logout()} type="button">
              Sign out
            </button>
          </div>
        </header>
        <main className="px-5 py-6">{children}</main>
      </div>
    </div>
  );
}

export function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-line bg-card p-4">
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-pine">{title}</h2>
      {children}
    </section>
  );
}

export function Metric({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-lg border border-line bg-card px-4 py-3">
      <p className="text-sm text-ink/70">{label}</p>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
    </div>
  );
}
