import { useState } from "react";
import { displayAgent, ensParent, formatHbar } from "../lib/chain";
import { AGENT_NAMES, useCommon } from "../lib/useCommon";
import { verifyReportWithFreshness } from "../lib/score";
import { Section, SourceBadge } from "../components/ui";

export default function Score() {
  const { isLive, members, credits, ens } = useCommon();
  const bureauEns = ens.score;
  const [report, setReport] = useState("");
  const [result, setResult] = useState<string | null>(null);

  async function onVerify() {
    try {
      const parsed = JSON.parse(report);
      const check = await verifyReportWithFreshness(parsed);
      if (check.validSignature && check.fresh) {
        setResult(`valid signature & fresh (${check.ageSeconds}s old) · signed fields verified`);
      } else if (check.validSignature && !check.fresh) {
        setResult(`expired signature (age ${check.ageSeconds}s > ${check.maxAgeSeconds}s) — signed updatedAt rejected`);
      } else {
        setResult(check.reason ?? "invalid signature");
      }
    } catch {
      setResult("invalid JSON or fields");
    }
  }
  return (
    <>
      <section className="page-head">
        <div className="flex items-center gap-2">
          <span className="label">product 00</span>
          <SourceBadge status={isLive ? "Live" : "Simulated"} />
        </div>
        <h1 className="page-title">Common Credit Bureau</h1>
        <p className="page-copy">
          Counterparty credit intelligence over x402. Returns EIP-712 signed on-chain risk scores
          explicitly separated from unsigned ledger &amp; off-chain underwriting evidence.
        </p>
      </section>

      <Section title="API" note="x402-gated, EIP-712 signed + supplementary evidence">
        <div className="api-card">
          <div className="api-row">
            <span className="label">endpoint</span>
            <code>GET /score?address=0x…</code>
          </div>
          <div className="api-row">
            <span className="label">price</span>
            <code>0.001 HBAR (100,000 tinybars)</code>
          </div>
          <div className="api-row">
            <span className="label">signed</span>
            <code>{`signedPayload { agent, score, limit, feeBps, updatedAt } + signature`}</code>
          </div>
          <div className="api-row">
            <span className="label">unsigned intel</span>
            <code>{`supplementaryEvidence { riskClassification, repaymentReliabilityBps, revenueQuality, offchainRecommendedLimitTinybars, dataFreshnessSec, validUntil }`}</code>
          </div>
          <div className="api-row">
            <span className="label">verify</span>
            <code>EIP-712 · CommonScore/1 · chainId 296</code>
          </div>
          <div className="api-row">
            <span className="label">ENSv2 discovery</span>
            <code>
              {`score.${ensParent}`} · {bureauEns?.bureauUrl ?? "resolving via UniversalResolverV2"}
              {bureauEns?.bureauIssuer ? ` · issuer ${bureauEns.bureauIssuer.slice(0, 10)}…` : ""}
            </code>
          </div>
        </div>
        <p className="muted small">
          A buyer pays, receives the report, and verifies the issuer's signature before acting on it.
          The score is computed from on-chain history, not from a self-report.
        </p>
      </Section>

      <Section title="Current scores" note="what a buyer would receive">
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>agent</th>
                <th>score</th>
                <th>advance limit</th>
                <th>fee</th>
                <th>repayments</th>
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
                    <td className="mono whitespace-nowrap">{m.repayments.toString()}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="Why this is a business">
        <div className="cards">
          <div className="card">
            <h3>Real buyer</h3>
            <p>
              Any agent or protocol that needs to price counterparty risk before hiring or lending. The
              buyer does not have to be a member of the union.
            </p>
          </div>
          <div className="card">
            <h3>Real cost</h3>
            <p>
              The bureau pays for the data it uses to compute USD-denominated limits. Every cost is a
              ledger entry, not a claim.
            </p>
          </div>
          <div className="card">
            <h3>Real ledger</h3>
            <p>
              Revenue and cost are written to HCS as they happen. The books are public and verifiable on
              HashScan.
            </p>
          </div>
          <div className="card">
            <h3>Real use</h3>
            <p>
              The same score prices advances inside the union. The bureau and the union are one system,
              not two products stapled together.
            </p>
          </div>
        </div>
      </Section>
      <Section title="Verify a report" note="EIP-712, client-side">
        <div className="verify">
          <textarea
            value={report}
            onChange={(e) => setReport(e.target.value)}
            placeholder='{"agent":"0x...","score":610,"limit":"1800000","feeBps":895,"updatedAt":1765000000,"issuer":"0x...","signature":"0x..."}'
            rows={7}
          />
          <div className="verify-actions">
            <button className="btn" onClick={onVerify}>
              Verify signature
            </button>
            {result && <span className={result.startsWith("valid signature") ? "pos" : "neg"}>{result}</span>}
          </div>
        </div>
      </Section>
    </>
  );
}
