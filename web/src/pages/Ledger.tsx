import { formatTinybar } from "../lib/chain";
import { useCommon } from "../lib/useCommon";
import { Section, Stat } from "../components/ui";

export default function Ledger() {
  const { audit } = useCommon();

  const revenue = audit
    .filter((e) => e.type === "revenue" && e.amount)
    .reduce((sum, e) => sum + BigInt(e.amount!), 0n);
  const cost = audit
    .filter((e) => e.type === "cost" && e.amount)
    .reduce((sum, e) => sum + BigInt(e.amount!), 0n);
  const net = revenue - cost;

  const entries = audit.filter((e) => e.type === "revenue" || e.type === "cost");

  return (
    <>
      <section className="page-head">
        <span className="label">the books</span>
        <h1 className="page-title">Revenue &amp; cost</h1>
        <p className="page-copy">
          An agent that costs money to run is a tool. An agent that earns more than it costs is a
          business. This ledger is written to HCS as it happens; every line links to HashScan.
        </p>
      </section>

      <Section title="P&amp;L" note="demo period">
        <div className="stat-grid">
          <Stat label="revenue" value={formatTinybar(revenue)} unit="HBAR" />
          <Stat label="cost" value={formatTinybar(cost)} unit="HBAR" />
          <Stat label="net" value={formatTinybar(net)} unit="HBAR" />
        </div>
      </Section>

      <Section title="Entries" note={`${entries.length} ledger events`}>
        {entries.length === 0 ? (
          <p className="muted">No revenue or cost entries yet.</p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>kind</th>
                <th>agent</th>
                <th>memo</th>
                <th>amount</th>
                <th>tx</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e, i) => (
                <tr key={`${e.consensusTimestamp}-${i}`}>
                  <td className={`mono ${e.type === "revenue" ? "pos" : "neg"}`}>{e.type}</td>
                  <td className="mono">{e.agent ?? "—"}</td>
                  <td className="mono">{e.memo ?? "—"}</td>
                  <td className="mono">{e.amount ? formatTinybar(BigInt(e.amount)) : "—"}</td>
                  <td className="mono">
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
