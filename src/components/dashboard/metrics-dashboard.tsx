"use client";

import { useEffect, useState } from "react";
import { sessionFetch } from "@/lib/session-fetch";
import { CardLink } from "@/components/ui/card";

type MetricDefinition = {
  label: string;
  endpoint: string;
  description: string;
  href: string;
};

type MetricState = { value: string; description: string; loading: boolean };
type Payload = { items?: unknown[]; total?: number };

function objectValue(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? value as Record<string, unknown> : {};
}

export function MetricsDashboard({
  title,
  description,
  metrics,
}: {
  title: string;
  description: string;
  metrics: MetricDefinition[];
}) {
  const [states, setStates] = useState<MetricState[]>(() => metrics.map(() => ({ value: "—", description: "Loading current records…", loading: true })));

  useEffect(() => {
    const controller = new AbortController();
    async function loadMetric(metric: MetricDefinition, index: number) {
      try {
        const response = await sessionFetch(metric.endpoint, { cache: "no-store", signal: controller.signal });
        const body: unknown = await response.json().catch(() => null);
        if (!response.ok) {
          const restricted = response.status === 401 || response.status === 403;
          setStates((current) => current.map((state, stateIndex) => stateIndex === index
            ? { value: restricted ? "Restricted" : "Unavailable", description: restricted ? "Your role cannot read this dataset." : "The source service did not return a count.", loading: false }
            : state));
          return;
        }
        const payload = objectValue(body) as Payload;
        const count = Array.isArray(body) ? body.length : typeof payload.total === "number" ? payload.total : Array.isArray(payload.items) ? payload.items.length : null;
        setStates((current) => current.map((state, stateIndex) => stateIndex === index
          ? { value: count === null ? "Available" : new Intl.NumberFormat("en-KE").format(count), description: count === 0 ? "No records have arrived yet." : metric.description, loading: false }
          : state));
      } catch (cause) {
        if (cause instanceof Error && cause.name === "AbortError") return;
        setStates((current) => current.map((state, stateIndex) => stateIndex === index
          ? { value: "Unavailable", description: "The source service could not be reached.", loading: false }
          : state));
      }
    }
    void Promise.all(metrics.map((metric, index) => loadMetric(metric, index)));
    return () => controller.abort();
  }, [metrics]);

  return (
    <main className="workspace-page">
      <div className="workspace-heading">
        <div>
          <p className="eyebrow">EDUMONITOR KENYA</p>
          <h1>{title}</h1>
          <p className="workspace-description">{description}</p>
        </div>
      </div>
      <section className="metric-grid" aria-label="Current data coverage">
        {metrics.map((metric, index) => {
          const state = states[index] ?? { value: "—", description: "Loading current records…", loading: true };
          return (
            <CardLink className="metric-card" href={metric.href} key={metric.label} aria-busy={state.loading}>
              <span className="metric-label">{metric.label}</span>
              <strong>{state.value}</strong>
              <span className="metric-description">{state.description}</span>
              <span className="metric-link">Open records <span aria-hidden="true">→</span></span>
            </CardLink>
          );
        })}
      </section>
      <p className="workspace-footnote">Counts reflect records visible within your assigned access scope. Restricted or unavailable data is shown separately from a zero count.</p>
    </main>
  );
}
