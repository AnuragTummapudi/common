import { useState } from "react";
import { useCommon } from "../lib/useCommon";
import { LogList, Section } from "../components/ui";

const FILTERS = ["all", "decision", "contribution", "bid", "payout", "advance", "repay", "revenue", "cost"] as const;

export default function Activity() {
  const { audit } = useCommon();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("all");

  const entries = filter === "all" ? audit : audit.filter((e) => e.type === filter);

  return (
    <Section title="Audit log" note={`${entries.length} events on HCS`}>
      <div className="filters">
        {FILTERS.map((f) => (
          <button
            key={f}
            className={filter === f ? "filter active" : "filter"}
            onClick={() => setFilter(f)}
          >
            {f}
          </button>
        ))}
      </div>
      <LogList entries={entries} />
    </Section>
  );
}
