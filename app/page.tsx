import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { resolveActor } from "@/lib/filelayer";
import { AuthForm } from "./auth-form";
import { CreateOrganization } from "./create-organization";
import { FilesPanel } from "./files-panel";

export default async function Home() {
  const session = await auth.api.getSession({ headers: await headers() });

  if (!session) {
    return (
      <div className="space-y-8">
        <section className="space-y-3">
          <h1 className="text-2xl font-semibold">Documents for each client</h1>
          <p>Each client is an organization. Its members see its documents, and nobody else does.</p>
          <p>Share a document with someone outside through a link that expires, take it back at any time, and see who opened what, refused attempts included.</p>
        </section>
        <AuthForm />
      </div>
    );
  }

  // Files belong to an organization (Filelayer calls it a workspace). Without an active
  // organization the file routes answer 401, so ask for one first.
  if (!session.session.activeOrganizationId) {
    return (
      <section className="space-y-4">
        <p>Documents belong to an organization. Create one for a client, pick one above, or open an invitation link.</p>
        <CreateOrganization />
      </section>
    );
  }

  // The same check the file routes make: a member row in the active organization, read now.
  const actor = await resolveActor();
  if (!actor) {
    return (
      <section className="space-y-4">
        <p>You are not a member of this organization. Pick another one above, or create one.</p>
        <CreateOrganization />
      </section>
    );
  }
  return (
    <div className="space-y-8">
      <FilesPanel canReadAudit={actor.role === "admin" || actor.role === "owner"} />
      <details className="text-sm">
        <summary className="cursor-pointer">New organization</summary>
        <div className="pt-3"><CreateOrganization /></div>
      </details>
    </div>
  );
}
