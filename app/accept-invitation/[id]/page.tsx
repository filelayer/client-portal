import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { AuthForm } from "../../auth-form";
import { Accept } from "./accept";

export default async function AcceptInvitation({ params }: PageProps<"/accept-invitation/[id]">) {
  const { id } = await params;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return (
      <div className="space-y-4">
        <p>Sign in, or create an account, with the email address the invitation was sent to.</p>
        <AuthForm then={`/accept-invitation/${encodeURIComponent(id)}`} />
      </div>
    );
  }
  return <Accept id={id} email={session.user.email} />;
}
