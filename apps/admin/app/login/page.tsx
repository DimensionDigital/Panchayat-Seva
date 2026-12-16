"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "../../lib/api";

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      await api("/admin/login", { method: "POST", body: JSON.stringify({ username, password }) });
      router.replace("/");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Sign-in failed");
      setPending(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6">
      <p className="text-xs uppercase tracking-[0.16em] text-pine">Pilot environment</p>
      <h1 className="mt-2 text-3xl font-semibold">Panchayat Seva</h1>
      <p className="mt-2 text-sm text-ink/75">
        Administrative sign-in for the Panchayat Seva pilot. There is no public registration.
      </p>
      <form className="mt-6 space-y-4 rounded-lg border border-line bg-card p-5" onSubmit={(event) => void submit(event)}>
        <label className="block text-sm">
          Username
          <input
            className="mt-1 w-full rounded border border-line bg-white px-3 py-2"
            autoComplete="username"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
          />
        </label>
        <label className="block text-sm">
          Password
          <input
            className="mt-1 w-full rounded border border-line bg-white px-3 py-2"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        {error ? <p className="text-sm text-red-800">{error}</p> : null}
        <button className="rounded bg-pine px-4 py-2 text-white disabled:opacity-60" disabled={pending} type="submit">
          {pending ? "Signing in" : "Sign in"}
        </button>
      </form>
    </main>
  );
}
