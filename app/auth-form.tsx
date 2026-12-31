"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";

// Sign in, or create an account, with email and password. After either, the page renders again
// on the server with the new session.
export function AuthForm({ then = "/" }: { then?: string }) {
  const router = useRouter();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(form: FormData) {
    setBusy(true);
    setError(null);
    const email = String(form.get("email"));
    const password = String(form.get("password"));
    const result =
      mode === "in"
        ? await authClient.signIn.email({ email, password })
        : await authClient.signUp.email({ email, password, name: String(form.get("name")) });
    setBusy(false);
    if (result.error) return setError(result.error.message ?? "That did not work.");
    router.push(then);
    router.refresh();
  }

  return (
    <form action={submit} className="max-w-sm space-y-3">
      <h2 className="text-lg font-semibold">{mode === "in" ? "Sign in" : "Create an account"}</h2>
      {mode === "up" && (
        <label className="block text-sm">
          Name
          <input name="name" required autoComplete="name" className="mt-1 block w-full rounded border px-2 py-1" />
        </label>
      )}
      <label className="block text-sm">
        Email
        <input name="email" type="email" required autoComplete="email" spellCheck={false} className="mt-1 block w-full rounded border px-2 py-1" />
      </label>
      <label className="block text-sm">
        Password
        <input name="password" type="password" required minLength={8} autoComplete={mode === "in" ? "current-password" : "new-password"} className="mt-1 block w-full rounded border px-2 py-1" />
      </label>
      <p className="text-sm text-red-600" role="alert">{error}</p>
      <div className="flex items-center gap-3">
        <button type="submit" disabled={busy} className="whitespace-nowrap rounded border px-3 py-1 disabled:opacity-50">
          {busy ? "Working\u2026" : mode === "in" ? "Sign in" : "Create account"}
        </button>
        <button type="button" className="text-sm underline" onClick={() => setMode(mode === "in" ? "up" : "in")}>
          {mode === "in" ? "No account yet? Create one" : "Have an account? Sign in"}
        </button>
      </div>
    </form>
  );
}
