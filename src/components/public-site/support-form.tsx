"use client";

import { useState, type FormEvent } from "react";
import { CheckCircle2, LockKeyhole } from "lucide-react";

export function SupportForm() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [reference, setReference] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setPending(true); setError(""); setReference("");
    const form = event.currentTarget;
    const data = new FormData(form);
    const payload = {
      name: String(data.get("name") ?? ""), email: String(data.get("email") ?? ""),
      topic: String(data.get("topic") ?? ""), message: String(data.get("message") ?? ""),
      privacyConsent: data.get("privacyConsent") === "on", website: String(data.get("website") ?? ""),
    };
    try {
      const response = await fetch("/api/public/support", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      const result = await response.json() as { reference?: string; error?: string };
      if (!response.ok || !result.reference) throw new Error(result.error ?? "Your request could not be submitted.");
      setReference(result.reference); form.reset();
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : "Your request could not be submitted.");
    } finally { setPending(false); }
  }

  return <section className="public-form-card">
    {reference && <div className="public-receipt" role="status"><CheckCircle2 size={24} /><div><strong>Help request received</strong><p>Your request has been saved for follow-up.</p><span>Reference: <b>{reference}</b></span></div></div>}
    {error && <div role="alert" className="public-form-error">{error}</div>}
    <form className="public-form public-help-form" onSubmit={submit}>
      <div className="public-form-grid">
        <label>Your name<input name="name" required minLength={2} maxLength={160} autoComplete="name" /></label>
        <label>Email<input name="email" type="email" required maxLength={320} autoComplete="email" /></label>
        <label className="public-field-full">What do you need help with?<select name="topic" defaultValue="" required><option value="" disabled>Select a topic</option><option value="GENERAL">General question</option><option value="REGISTRATION">School registration</option><option value="INTEGRATION">School integration</option><option value="API">API or developer support</option><option value="ACCESSIBILITY">Accessibility</option></select></label>
        <label className="public-field-full">Message<textarea name="message" required minLength={20} maxLength={4000} rows={6} placeholder="Describe the issue. Do not include passwords, API secrets, or identifiable learner records." /></label>
      </div>
      <label className="public-consent"><input type="checkbox" name="privacyConsent" required /><span>I consent to this information being used to handle my help request.</span></label>
      <label className="public-honeypot" aria-hidden="true">Leave this field empty<input name="website" tabIndex={-1} autoComplete="off" /></label>
      <div className="public-form-actions"><span><LockKeyhole size={16} /> Please do not include credentials or identifiable learner records.</span><button className="public-button public-button-primary" disabled={pending}>{pending ? "Sending…" : "Send help request"}</button></div>
    </form>
  </section>;
}
