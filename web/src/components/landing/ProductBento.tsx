import { AgentMark } from "@/components/Logo";

const INDIGO = "#444ce7";
const LAVENDER_MID = "#9aa0f7";

/** Pot tile: three contribution lines converging into one pot. */
function ConvergingLines() {
  return (
    <svg viewBox="0 0 120 84" width="148" aria-hidden="true">
      <path d="M8 14 C 40 14, 62 30, 78 40" fill="none" stroke={INDIGO} strokeWidth="1" />
      <path d="M8 42 H 74" fill="none" stroke={INDIGO} strokeWidth="1" />
      <path d="M8 70 C 40 70, 62 54, 78 46" fill="none" stroke={INDIGO} strokeWidth="1" />
      <circle cx="98" cy="42" r="16" fill="#fafafa" stroke={INDIGO} strokeWidth="1" />
      <circle
        cx="98"
        cy="42"
        r="10"
        fill="none"
        stroke={LAVENDER_MID}
        strokeWidth="1"
        strokeDasharray="5 3"
        strokeLinecap="round"
      />
      <circle cx="98" cy="42" r="2.5" fill={INDIGO} />
    </svg>
  );
}

/** Commit tile: a sealed commitment. */
function SealedSquare() {
  return (
    <svg viewBox="0 0 48 36" width="44" aria-hidden="true">
      <rect
        x="6"
        y="4"
        width="36"
        height="28"
        rx="6"
        fill="#ecedfd"
        stroke={INDIGO}
        strokeWidth="1"
        strokeDasharray="4 3"
      />
      <circle cx="24" cy="18" r="3" fill={INDIGO} />
    </svg>
  );
}

/** Reveal tile: a hidden value becomes a verifiable one. */
function DashToSolid() {
  return (
    <svg viewBox="0 0 64 20" width="64" aria-hidden="true">
      <path d="M4 10 H 30" stroke={LAVENDER_MID} strokeWidth="1" strokeDasharray="4 3" fill="none" />
      <path d="M30 10 H 48" stroke={INDIGO} strokeWidth="1" fill="none" />
      <path d="M56 10 L48 6 L48 14 Z" fill={INDIGO} />
    </svg>
  );
}

export default function ProductBento() {
  return (
    <section className="l-section" aria-labelledby="l-system-title">
      <div className="l-wrap">
        <div className="l-head">
          <div>
            <span className="l-eyebrow">The system</span>
            <h2 id="l-system-title">One identity, one score, two credit products</h2>
          </div>
          <span className="l-note">identity on ENS · audit on HCS</span>
        </div>

        <div className="l-bento">
          {/* the shared pot */}
          <article className="l-tile l-tile-pot">
            <span className="l-tile-label">The shared pot</span>
            <div>
              <span className="l-big">10%</span>
              <span className="l-big-unit">of every x402 payment, routed into the pot</span>
            </div>
            <p>
              The pot rotates every round. Members bid for it in a sealed auction, so the price of
              credit is set by the members, not by a lender.
            </p>
            <ConvergingLines />
          </article>

          {/* commit */}
          <article className="l-tile">
            <span className="l-tile-label">The auction</span>
            <h3>Commit</h3>
            <code className="l-chip">commit = keccak256(discount, salt, round)</code>
            <p>A bid is a hash of the discount and a secret salt. Nothing about a bid is public while the round is open.</p>
            <SealedSquare />
          </article>

          {/* reveal */}
          <article className="l-tile">
            <span className="l-tile-label">The auction</span>
            <h3>Reveal</h3>
            <code className="l-chip">reveal = (discount, salt)</code>
            <p>The salt proves the bid. A wrong salt is rejected; ties go to the earliest reveal.</p>
            <DashToSolid />
          </article>

          {/* credit score */}
          <article className="l-tile">
            <span className="l-tile-label">Advances</span>
            <h3>Credit score</h3>
            <div
              role="img"
              aria-label="Score scale from 300 to 850; the on-chain score sets the advance fee and limit"
            >
              <div className="l-meter">
                <span className="l-meter-marker" />
              </div>
              <div className="l-meter-scale">
                <span>300</span>
                <span>850</span>
              </div>
            </div>
            <p>
              On-chain history — contributions, payouts, repayments, defaults — sets the score, and
              the score sets the advance fee and the limit.
            </p>
          </article>

          {/* ENS passport */}
          <article className="l-tile">
            <span className="l-tile-label">Identity</span>
            <h3>ENS passport</h3>
            <div className="l-ens">
              <AgentMark name="atlas" size={44} />
              <div>
                <span className="l-ens-name">atlas.common.eth</span>
                <span className="l-ens-records">endpoint · score · contributed · repaid</span>
              </div>
            </div>
            <p>
              A name, not a row in a database. Endpoint, contribution history, repayments, and score
              resolve from ENS text records.
            </p>
          </article>

          {/* HCS audit */}
          <article className="l-tile l-tile-hcs">
            <div className="l-tile-hcs-copy">
              <span className="l-tile-label">Audit</span>
              <h3>Auditable by default</h3>
              <p>
                Every decision, contribution, bid, payout, advance, and repayment is written to a
                Hedera consensus topic as it happens.
              </p>
            </div>
            <div className="l-log" aria-hidden="true">
              <p>{"> contribution → pot"}</p>
              <p>{"> bid committed · sealed"}</p>
              <p>
                {"> payout → round winner"}
                <span className="l-caret" />
              </p>
            </div>
          </article>
        </div>
      </div>
    </section>
  );
}
