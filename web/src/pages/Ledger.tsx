import { displayAgent, formatTinybar } from "../lib/chain";
import { useCommon } from "../lib/useCommon";
import { Section, SourceBadge, Stat } from "../components/ui";

export default function Ledger() {
  const { isLive, audit, treasurySummary } = useCommon();

  const verifiedRev = treasurySummary
    ? BigInt(treasurySummary.verifiedExternalRevenueTinybars)
    : audit
        .filter((e) => e.type === "revenue" && e.classification === "external_verified" && e.amount)
        .reduce((sum, e) => sum + BigInt(e.amount!), 0n);

  const unverifiedRev = treasurySummary
    ? BigInt(treasurySummary.unverifiedExternalRevenueTinybars)
    : audit
        .filter(
          (e) =>
            e.type === "revenue" &&
            e.classification !== "external_verified" &&
            e.classification !== "internal_revenue" &&
            e.amount,
        )
        .reduce((sum, e) => sum + BigInt(e.amount!), 0n);

  const internalRev = treasurySummary
    ? BigInt(treasurySummary.internalRevenueTinybars)
    : audit
        .filter((e) => e.type === "revenue" && e.classification === "internal_revenue" && e.amount)
        .reduce((sum, e) => sum + BigInt(e.amount!), 0n);

  const cost = treasurySummary
    ? BigInt(treasurySummary.operatingExpensesTinybars) + BigInt(treasurySummary.financingFeesTinybars)
    : audit
        .filter((e) => e.type === "cost" && e.amount)
        .reduce((sum, e) => sum + BigInt(e.amount!), 0n);

  const net = verifiedRev + unverifiedRev - cost;
  const verifiedNet = verifiedRev - cost;

  const entries = audit.filter((e) => e.type === "revenue" || e.type === "cost" || e.type === "repay" || e.type === "contribution");

  return (
    <>
      <section className="page-head">
        <div className="flex items-center gap-2">
          <span className="label">the books</span>
          <SourceBadge status={isLive ? "Live" : "Simulated"} />
        </div>
        <h1 className="page-title">Revenue &amp; cost</h1>
        <p className="page-copy">
          Verified external customer revenue is separated from unverified external payers and internal
          builder fixtures. Loan principal and capital deposits are never counted as revenue.
        </p>
      </section>

      <Section title="P&amp;L &amp; Revenue Provenance" note={isLive ? "on-chain + HCS" : "simulated fixture"}>
        <div className="stat-grid">
          <Stat label="verified external" value={formatTinybar(verifiedRev)} unit="HBAR" />
          <Stat label="unverified external" value={formatTinybar(unverifiedRev)} unit="HBAR" />
          <Stat label="internal builder" value={formatTinybar(internalRev)} unit="HBAR" />
          <Stat label="operating + fee cost" value={formatTinybar(cost)} unit="HBAR" />
          <Stat label="net operating profit" value={formatTinybar(net)} unit="HBAR" />
          <Stat label="strict verified profit" value={formatTinybar(verifiedNet)} unit="HBAR" />
        </div>
      </Section>

      <Section title="Entries" note={`${entries.length} ledger events`}>
        {entries.length === 0 ? (
          <p className="muted">No revenue or cost entries yet.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>kind</th>
                  <th>classification</th>
                  <th>agent</th>
                  <th>memo</th>
                  <th>amount</th>
                  <th>tx</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((e, i) => (
                  <tr key={`${e.consensusTimestamp}-${i}`}>
                    <td className={`mono whitespace-nowrap ${e.type === "revenue" ? "pos" : "neg"}`}>{e.type}</td>
                    <td className="mono whitespace-nowrap">{e.classification ?? "—"}</td>
                    <td className="mono whitespace-nowrap" title={e.agent ?? undefined}>{displayAgent(e.agent)}</td>
                    <td className="mono min-w-[160px]">{e.memo ?? "—"}</td>
                    <td className="mono whitespace-nowrap">{e.amount ? formatTinybar(BigInt(e.amount)) : "—"}</td>
                    <td className="mono whitespace-nowrap">
                      {e.tx ? (
                        <a
                          className="link"
                          href={`https://hashscan.io/testnet/transaction/${e.tx}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {e.tx.slice(0, 10)}…
                        </a>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section title="What counts">
        <div className="cards">
          <div className="card">
            <h3>Revenue</h3>
            <p>
              Payments from counterparties that are not the builder. A score sale to another agent or
              protocol counts. A payment from our own wallet does not.
            </p>
          </div>
          <div className="card">
            <h3>Cost</h3>
            <p>
              Inputs the agent pays for itself: data, inference, compute. Each cost is an x402 payment or
              a recorded invoice, not an estimate.
            </p>
          </div>
        </div>
      </Section>
    </>
  );
}
