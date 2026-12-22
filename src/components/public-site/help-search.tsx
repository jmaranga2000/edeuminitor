"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";

const articles = [
  { category: "School registration", question: "What is needed to register a school?", answer: "Provide the government school code, school name, ownership, school levels, operating mode, physical address, active county, constituency and ward, and GPS coordinates inside the selected ward. Add an authorized school contact. A submitted request is reviewed before the school becomes active." },
  { category: "School registration", question: "Does submitting a registration request activate integration?", answer: "No. Registration is a review request. School approval and integration provisioning are separate steps handled by authorized government users." },
  { category: "Integrations", question: "How do I connect an existing school system?", answer: "An authorized government user provisions and approves an integration for the school. The integration then uses client credentials and scoped ingestion routes. Read the integration guide before sending data." },
  { category: "Integrations", question: "Can I create an integration key from the public website?", answer: "No. Client credentials are created inside the authenticated government portal after the school is approved. Never enter a client secret into a support form or public page." },
  { category: "Data and privacy", question: "Does EduMonitor replace school management software?", answer: "No. EduMonitor supports government-level monitoring and reporting. School systems remain responsible for their operational workflows and source records." },
  { category: "Data and privacy", question: "Can the public view identifiable student or staff records?", answer: "Public pages do not expose private records. Access to government monitoring data is role-controlled. Integrations should submit only fields permitted by the approved contracts and suppress small groups where required." },
  { category: "Developer support", question: "Where can I find the live API routes?", answer: "Use the API reference on this site. It documents the currently implemented token and ingestion operations. There is no public sandbox environment configured here." },
  { category: "Developer support", question: "Where do I report an API issue?", answer: "Use the help request form and choose API or developer support. Include the endpoint, time, HTTP status and a request ID if available. Never include secrets or identifiable learner records." },
];

export function HelpSearch() {
  const [query, setQuery] = useState("");
  const visible = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return normalized ? articles.filter((item) => `${item.category} ${item.question} ${item.answer}`.toLowerCase().includes(normalized)) : articles;
  }, [query]);
  return <section className="public-help-library">
    <label className="public-docs-search"><Search size={18} /><span className="sr-only">Search help articles</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search help topics…" /></label>
    <p className="public-search-count" aria-live="polite">{visible.length} help article{visible.length === 1 ? "" : "s"}</p>
    <div className="public-help-articles">{visible.map((item) => <details className="public-faq" key={item.question}><summary>{item.question}<span>{item.category}</span></summary><p>{item.answer}</p></details>)}{!visible.length && <p className="public-empty-search">No help article matches. Send a help request and include the page or workflow you are using.</p>}</div>
  </section>;
}
