import { useMemo, useState } from "react";
import { formatHbar } from "../lib/chain";
import { AGENT_NAMES, useCommon } from "../lib/useCommon";
import { Section, Stat } from "../components/ui";

export default function Credit() {
  const { members, credits } = useCommon();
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
        <span className="label">product 02</span>
        <h1 className="page-title">Advances</h1>
        <p className="page-copy">
          An agent borrows against its verified x402 revenue. The pool funds the advance, the agent repays
          from future payments, and the fee is priced by its on-chain credit score. No collateral, no
          human underwriter.
        </p>
      </section>

      <Section title="Borrowing table" note="limit = min(2 × contributed, pot / 4)">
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
              return (
                <tr key={m.wallet}>
                  <td className="mono">{AGENT_NAMES[i] ?? m.wallet}</td>
                  <td className="mono">{c?.score.toString() ?? "—"}</td>
                  <td className="mono">{c ? formatHbar(c.limit) : "—"}</td>
                  <td className="mono">{c ? `${Number(c.feeBps) / 100}%` : "—"}</td>
                  <td className="mono">{c?.active ? formatHbar(c.principal) : "none"}</td>
                  <td className="mono">{c ? formatHbar(c.repaid) : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Section>

      <Section title="Quote" note="what an advance would cost">
        <div className="quote">
          <div className="quote-form">
            <label>
              agent
              <select value={selected} onChange={(e) => setSelected(Number(e.target.value))}>
                {members.map((m, i) => (
                  <option key={m.wallet} value={i}>
                    {AGENT_NAMES[i] ?? m.wallet}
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
    </>
  );
}
