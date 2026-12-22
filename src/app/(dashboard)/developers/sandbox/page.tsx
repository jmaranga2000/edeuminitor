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
  if (!sessionId) redirect("/developers/login");
  let identity: Awaited<ReturnType<GovernmentAuthService["resolveSession"]>> = null;
  try {
    await connectMongo("edumonitor-developer-sandbox-page");
    identity = await new GovernmentAuthService().resolveSession(sessionId);
  } catch {
    redirect("/login?error=identity_unavailable");
  }
  if (!identity) redirect("/developers/login");
  if (!identity.principal.permissions.includes("integrations.manage") && !identity.principal.permissions.includes("developers.sandbox")) {
    return <main className="workspace-page developer-sandbox-page"><section className="developer-sandbox-denied"><span><ShieldAlert size={24} /></span><p className="eyebrow">DEVELOPER WORKSPACE</p><h1>Developer access required</h1><p>This account cannot use the sandbox. Sign in with a developer account or ask an access administrator to grant developer sandbox access.</p><Link className="secondary-button" href="/developers/login">Developer sign in</Link> <Link className="secondary-button" href="/">Back to home</Link></section></main>;
  }

  return <main className="workspace-page developer-sandbox-page">
    <header className="developer-sandbox-page-heading"><div><p className="eyebrow">AUTHENTICATED DEVELOPER WORKSPACE</p><h1>Integration contract sandbox</h1><p>Validate request bodies against EduMonitor’s current server schemas before asking for production integration access.</p></div><span className="developer-sandbox-session"><LockKeyhole size={15} /> Signed in as {identity.displayName}</span></header>
    <section className="developer-sandbox-intro"><span><FlaskConical size={20} /></span><div><strong>Test safely before requesting approval.</strong><p>This sandbox checks JSON contracts only. It does not issue machine tokens, make production ingestion calls, or store the request body.</p></div><Link href="/developers/api">API reference <span aria-hidden="true">↗</span></Link></section>
    <DeveloperSandbox canManageIntegrations={identity.principal.permissions.includes("integrations.manage")} />
  </main>;
}
