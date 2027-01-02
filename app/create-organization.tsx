"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";

// A new organization, for one client. Whoever creates it is its owner, and it becomes the active one.
export function CreateOrganization() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(form: FormData) {
    setBusy(true);
    setError(null);
    const name = String(form.get("name")).trim();
    // The slug only has to be unique; a random tail keeps two clients of the same name apart.
    const slug = `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "org"}-${crypto.randomUUID().slice(0, 8)}`;
    const result = await authClient.organization.create({ name, slug });
    setBusy(false);
    if (result.error) return setError(result.error.message ?? "That did not work.");
    router.refresh();
  }

  return (
    <form action={submit} className="flex flex-wrap items-end gap-3">
      <label className="text-sm">
        New organization
        <input name="name" required maxLength={100} className="mt-1 block rounded border px-2 py-1" />
      </label>
      <button type="submit" disabled={busy} className="whitespace-nowrap rounded border px-3 py-1 disabled:opacity-50">
        {busy ? "Creating\u2026" : "Create"}
      </button>
      <p className="w-full text-sm text-red-600" role="alert">{error}</p>
    </form>
  );
}
