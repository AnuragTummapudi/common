import { useMemo, useState } from "react";
import { Section } from "../components/ui";

interface RoundResult {
  round: number;
  pot: number;
  winner: string;
  discount: number;
  payout: number;
  retained: number;
}

const NAMES = ["atlas", "echo", "nova"];

export default function Simulate() {
  const [contribution, setContribution] = useState(0.01);
  const [rounds, setRounds] = useState(6);
  const [rois, setRois] = useState([1.6, 1.3, 1.9]);

  const results = useMemo<RoundResult[]>(() => {
    const won = new Set<number>();
    const out: RoundResult[] = [];
    let retained = 0;

    for (let r = 1; r <= rounds; r++) {
      const pot = contribution * NAMES.length + retained;
      const eligible = NAMES.map((_, i) => i).filter((i) => !won.has(i));
      if (eligible.length === 0) break;

      const bids = eligible.map((i) => ({
        i,
        bid: Math.min(5000, Math.max(0, Math.round((rois[i] - 1) * 10000 * 0.8))),
      }));
      bids.sort((a, b) => b.bid - a.bid || a.i - b.i);
      const winner = bids[0];
      const payout = (pot * (10000 - winner.bid)) / 10000;
      retained = pot - payout;
      won.add(winner.i);

      out.push({
        round: r,
        pot,
        winner: NAMES[winner.i],
        discount: winner.bid / 100,
        payout,
        retained,
      });
    }
    return out;
  }, [contribution, rounds, rois]);

  const totalPaid = results.reduce((s, r) => s + r.payout, 0);
  const totalContributed = contribution * NAMES.length * results.length;

  return (
    <>
      <section className="page-head">
        <span className="label">sandbox</span>
        <h1 className="page-title">Simulate a pool</h1>
        <p className="page-copy">
          Change the contribution, the number of rounds, and each agent's expected return. The auction
          prices credit from that expectation. Nothing here touches the chain.
        </p>
      </section>

      <Section title="Inputs">
        <div className="sim-inputs">
          <label>
            contribution per agent per round (HBAR)
            <input
              type="number"
              step="0.001"
              min="0.001"
              value={contribution}
              onChange={(e) => setContribution(Number(e.target.value))}
            />
          </label>
          <label>
            rounds
            <input
              type="number"
              min="1"
              max="12"
              value={rounds}
              onChange={(e) => setRounds(Number(e.target.value))}
            />
          </label>
          {NAMES.map((name, i) => (
            <label key={name}>
              {name} expected ROI (×)
              <input
                type="number"
                step="0.1"
                min="1"
                max="3"
                value={rois[i]}
                onChange={(e) => {
                  const next = [...rois];
                  next[i] = Number(e.target.value);
                  setRois(next);
                }}
              />
            </label>
          ))}
        </div>
      </Section>

      <Section title="Rounds" note="deepest discount wins; discount stays in the pot">
        <table className="table">
          <thead>
            <tr>
              <th>round</th>
              <th>pot</th>
              <th>winner</th>
              <th>discount</th>
              <th>payout</th>
              <th>retained</th>
            </tr>
          </thead>
          <tbody>
            {results.map((r) => (
              <tr key={r.round}>
                <td className="mono">{r.round}</td>
                <td className="mono">{r.pot.toFixed(4)}</td>
                <td className="mono">{r.winner}</td>
                <td className="mono">{r.discount.toFixed(1)}%</td>
                <td className="mono">{r.payout.toFixed(4)}</td>
                <td className="mono">{r.retained.toFixed(4)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      <Section title="Summary">
        {results.length < rounds && (
          <p className="muted small" style={{ marginTop: 0 }}>
            Every agent has won once, so the pool stops after {results.length} rounds.
          </p>
        )}
        <div className="stat-grid">
          <div className="stat">
            <span className="label">total contributed</span>
            <span className="value">{totalContributed.toFixed(4)} HBAR</span>
          </div>
          <div className="stat">
            <span className="label">total paid out</span>
            <span className="value">{totalPaid.toFixed(4)} HBAR</span>
          </div>
          <div className="stat">
            <span className="label">rounds settled</span>
            <span className="value">{results.length}</span>
          </div>
          <div className="stat">
            <span className="label">retained in pool</span>
            <span className="value">
              {results.length ? results[results.length - 1].retained.toFixed(4) : "0.0000"} HBAR
            </span>
          </div>
        </div>
      </Section>
    </>
  );
}
