import { useState } from "react";
import { useCommon } from "../lib/useCommon";
import { LogList, Section, SourceBadge } from "../components/ui";

const FILTERS = ["all", "decision", "contribution", "bid", "payout", "advance", "repay", "revenue", "cost"] as const;

export default function Activity() {
  const { isLive, audit } = useCommon();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("all");

  const entries = filter === "all" ? audit : audit.filter((e) => e.type === filter);

  return (
    <Section title="Audit log" note={`${entries.length} events`}>
      <div className="mb-3 flex items-center gap-2 text-xs text-muted-foreground">
        <span>Stream mode:</span>
        <SourceBadge status={isLive ? "Live" : "Simulated"} />
      </div>
      <div className="filters" role="group" aria-label="Filter events">
        {FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            className={filter === f ? "filter active" : "filter"}
            aria-pressed={filter === f}
            onClick={() => setFilter(f)}
          >
            {f}
          </button>
        ))}
      </div>
      {entries.length === 0 ? (
        <div className="empty-state">
          <p className="muted">
            No {filter === "all" ? "" : `${filter} `}events in this round.
          </p>
          {filter !== "all" && (
            <button type="button" className="filter" onClick={() => setFilter("all")}>
              Clear filter
            </button>
          )}
        </div>
      ) : (
        <LogList entries={entries} />
      )}
    </Section>
  );
}
