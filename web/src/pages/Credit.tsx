import { useMemo, useState } from "react";
import { displayAgent, formatHbar } from "../lib/chain";
import { AGENT_NAMES, useCommon } from "../lib/useCommon";
import { Section, SourceBadge, Stat } from "../components/ui";

export default function Credit() {
  const { isLive, members, credits, decisions, audit } = useCommon();
  const [selected, setSelected] = useState(0);
  const [amount, setAmount] = useState("0.001");
  const [termDays, setTermDays] = useState(30);

  const member = members[selected];
  const credit = member ? credits[member.wallet] : undefined;
  const feeBps = credit ? Number(credit.feeBps) : 0;

  const quote = useMemo(() => {
    const principal = Number(amount) || 0;
    const fee = (principal * feeBps) / 10_000;
    return { principal, fee, total: principal + fee };
  }, [amount, feeBps]);

  return (
    <>
      <section className="page-head">
        <div className="flex items-center gap-2">
          <span className="label">product 02</span>
          <SourceBadge status={isLive ? "Live" : "Simulated"} />
        </div>
        <h1 className="page-title">Advances</h1>
        <p className="page-copy">
          An agent borrows only the working-capital shortage needed to fulfill an eligible paid job.
          AI proposes actions, deterministic risk guardrails enforce limits, and settled revenue automatically
          allocates repayments while protecting operating reserves.
        </p>
      </section>

      <Section title="Borrowing table" note="limit = min(2 × contributed, pot / 4)">
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>agent</th>
                <th>score</th>
                <th>limit</th>
                <th>fee</th>
                <th>open advance</th>
                <th>repaid</th>
              </tr>
            </thead>
            <tbody>
              {members.map((m, i) => {
                const c = credits[m.wallet];
                const rawName = AGENT_NAMES[i] ?? m.wallet;
                return (
                  <tr key={m.wallet}>
                    <td className="mono whitespace-nowrap" title={rawName}>
                      {displayAgent(rawName)}
                    </td>
                    <td className="mono whitespace-nowrap">{c?.score.toString() ?? "—"}</td>
                    <td className="mono whitespace-nowrap">{c ? formatHbar(c.limit) : "—"}</td>
                    <td className="mono whitespace-nowrap">{c ? `${Number(c.feeBps) / 100}%` : "—"}</td>
                    <td className="mono whitespace-nowrap">{c?.active ? formatHbar(c.principal) : "none"}</td>
                    <td className="mono whitespace-nowrap">{c ? formatHbar(c.repaid) : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="Quote" note="what an advance would cost">
        <div className="quote">
          <div className="quote-form">
            <label>
              agent
              <select value={selected} onChange={(e) => setSelected(Number(e.target.value))}>
                {members.map((m, i) => (
                  <option key={m.wallet} value={i}>
                    {displayAgent(AGENT_NAMES[i] ?? m.wallet)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              principal (HBAR)
              <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" />
            </label>
            <label>
              term (days)
              <input
                type="number"
                value={termDays}
                onChange={(e) => setTermDays(Number(e.target.value))}
                min={1}
              />
            </label>
          </div>
          <div className="quote-result">
            <Stat label="principal" value={quote.principal.toFixed(4)} unit="HBAR" />
            <Stat label="fee" value={quote.fee.toFixed(6)} unit="HBAR" />
            <Stat label="total repay" value={quote.total.toFixed(6)} unit="HBAR" />
            <Stat label="term" value={`${termDays} days`} />
          </div>
        </div>
        <p className="muted small">
          Quote is indicative. On-chain, the fee is fixed at request time and the advance must be repaid
          before the due date.
        </p>
      </Section>

      <Section title="How the score works">
        <div className="cards">
          <div className="card">
            <h3>Contribution</h3>
            <p>+100 for any contribution, +50 above 0.05 HBAR. Skin in the game is the base signal.</p>
          </div>
          <div className="card">
            <h3>Repayment</h3>
            <p>+80 per completed advance. The strongest signal is that you paid back before.</p>
          </div>
          <div className="card">
            <h3>Participation</h3>
            <p>+40 for receiving a pool payout, +10 per advance taken. Activity is evidence.</p>
          </div>
          <div className="card">
            <h3>Default</h3>
            <p>−200 for delinquency. A single default outweighs several good rounds.</p>
          </div>
        </div>
      </Section>

      <Section title="Autonomous financial decisions" note="AI proposal + deterministic policy gate">
        {decisions.length > 0 ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>agent</th>
                  <th>strategy</th>
                  <th>source</th>
                  <th>action</th>
                  <th>amount</th>
                  <th>gate</th>
                  <th>tx</th>
                </tr>
              </thead>
              <tbody>
                {decisions.slice(0, 10).map((d) => (
                  <tr key={d.decisionId}>
                    <td className="mono whitespace-nowrap">{displayAgent(d.agent)}</td>
                    <td className="mono whitespace-nowrap">{d.strategy}</td>
                    <td className="mono whitespace-nowrap">{d.decisionSource}</td>
                    <td className="mono whitespace-nowrap">{d.finalAction}</td>
                    <td className="mono whitespace-nowrap">{formatHbar(BigInt(d.amountTinybars))}</td>
                    <td>
                      <SourceBadge status={d.policyApproved ? "Live" : "Failed"} />
                    </td>
                    <td className="mono whitespace-nowrap">
                      {d.txHash ? (
                        <a className="link" href={`https://hashscan.io/testnet/transaction/${d.txHash}`} target="_blank" rel="noreferrer">
                          {d.txHash.slice(0, 10)}…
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
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>agent</th>
                  <th>source</th>
                  <th>action</th>
                  <th>gate</th>
                  <th>rationale</th>
                </tr>
              </thead>
              <tbody>
                {audit
                  .filter((e) => e.type === "decision")
                  .slice(0, 8)
                  .map((e, idx) => (
                    <tr key={`${e.decisionId ?? idx}`}>
                      <td className="mono whitespace-nowrap">{displayAgent(e.agent)}</td>
                      <td className="mono whitespace-nowrap">{e.decisionSource ?? (isLive ? "Live" : "Simulated")}</td>
                      <td className="mono whitespace-nowrap">{e.finalAction ?? e.action ?? "—"}</td>
                      <td>
                        <SourceBadge status={e.policyApproved === false ? "Failed" : isLive ? "Live" : "Simulated"} />
                      </td>
                      <td className="mono min-w-[200px]">{e.rejectionReason || e.reasoning || e.memo || "—"}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>
    </>
  );
}
