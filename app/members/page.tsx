import { resolveActor } from "@/lib/filelayer";
import { MembersPanel } from "./members-panel";

export default async function Members() {
  const actor = await resolveActor();
  if (!actor) return <p>Sign in and pick an organization first.</p>;
  if (actor.role !== "admin" && actor.role !== "owner") return <p>Only the organization&apos;s owners and admins manage its members.</p>;
  return <MembersPanel me={actor.user} />;
}
