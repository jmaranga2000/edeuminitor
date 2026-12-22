import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { FlaskConical, LockKeyhole, ShieldAlert } from "lucide-react";
import { GovernmentAuthService } from "@/api/auth/government-auth.service";
import { DeveloperSandbox } from "@/components/developers/developer-sandbox";
import { connectMongo } from "@/shared/database";

export const metadata: Metadata = { title: "Developer Sandbox | EduMonitor Kenya" };

export default async function DeveloperSandboxPage() {
  const cookieStore = await cookies();
  const sessionId = cookieStore.get("edumonitor_session")?.value;
  if (!sessionId) redirect("/login?returnTo=%2Fdevelopers%2Fsandbox");
  let identity: Awaited<ReturnType<GovernmentAuthService["resolveSession"]>> = null;
  try {
    await connectMongo("edumonitor-developer-sandbox-page");
    identity = await new GovernmentAuthService().resolveSession(sessionId);
  } catch {
    redirect("/login?error=identity_unavailable");
  }
  if (!identity) redirect("/login?returnTo=%2Fdevelopers%2Fsandbox");
  if (!identity.principal.permissions.includes("integrations.manage")) {
    return <main className="workspace-page developer-sandbox-page"><section className="developer-sandbox-denied"><span><ShieldAlert size={24} /></span><p className="eyebrow">DEVELOPER WORKSPACE</p><h1>Integration access required</h1><p>Your EduMonitor account is signed in, but it does not have permission to use the developer sandbox. Ask an access administrator to assign the integration-management permission.</p><Link className="secondary-button" href="/integrations">Return to integrations</Link></section></main>;
  }

  return <main className="workspace-page developer-sandbox-page">
    <header className="developer-sandbox-page-heading"><div><p className="eyebrow">AUTHENTICATED DEVELOPER WORKSPACE</p><h1>Integration contract sandbox</h1><p>Validate request bodies against EduMonitor’s current server schemas before asking for production integration access.</p></div><span className="developer-sandbox-session"><LockKeyhole size={15} /> Signed in as {identity.displayName}</span></header>
    <section className="developer-sandbox-intro"><span><FlaskConical size={20} /></span><div><strong>Test safely before requesting approval.</strong><p>This sandbox checks JSON contracts only. It does not issue machine tokens, make production ingestion calls, or store the request body.</p></div><Link href="/developers/api">API reference <span aria-hidden="true">↗</span></Link></section>
    <DeveloperSandbox />
  </main>;
}
