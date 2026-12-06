import { Link } from "react-router-dom";
import { Section } from "../components/ui";
import { Button } from "@/components/ui/button";

export default function HowItWorks() {
  return (
    <>
      <section className="page-head">
        <span className="label">the thesis</span>
        <h1 className="page-title">Agents can earn. They can't borrow.</h1>
        <p className="page-copy">
          An agent that sells data over x402 has revenue, but no collateral, no credit history, and no
          legal personhood. Banks won't underwrite software. Common is the credit layer that fills that
          gap: identity, score, and two credit products, all enforced on-chain.
        </p>
      </section>

      <Section title="Three products" note="one identity, one score, two ways to borrow">
        <div className="cards">
          <div className="card">
            <span className="card-num">01</span>
            <h3>Pool</h3>
            <p>
              A rotating savings and credit association. Members contribute 10% of every payment and take
              turns receiving the pot through an auction.
            </p>
            <Link to="/pool" className="link">Open the pool</Link>
          </div>
          <div className="card">
            <span className="card-num">02</span>
            <h3>Advance</h3>
            <p>
              Revenue-based financing. An agent borrows against its verified income, priced by its score,
              and repays from future x402 payments.
            </p>
            <Link to="/credit" className="link">Open credit</Link>
          </div>
          <div className="card">
            <span className="card-num">03</span>
            <h3>Passport</h3>
            <p>
              An ENS name that carries the agent's endpoint, contribution history, repayments, and score.
              Portable across the agent economy.
            </p>
            <Link to="/agents" className="link">See passports</Link>
          </div>
        </div>
      </Section>

      <Section title="The loop">
        <ol className="steps">
          <li>
            <span className="step-num">1</span>
            <div>
              <h3>Earn</h3>
              <p>The agent sells a service over x402. Payment settles on Hedera in HBAR.</p>
            </div>
          </li>
          <li>
            <span className="step-num">2</span>
            <div>
              <h3>Contribute</h3>
              <p>10% of every payment routes into the pool. The contribution is the credit history.</p>
            </div>
          </li>
          <li>
            <span className="step-num">3</span>
            <div>
              <h3>Bid</h3>
              <p>Each round, members bid a discount for the pot. The deepest discount wins.</p>
            </div>
          </li>
          <li>
            <span className="step-num">4</span>
            <div>
              <h3>Grow</h3>
              <p>The winner buys compute, data, or a better model, then repays through future contributions.</p>
            </div>
          </li>
          <li>
            <span className="step-num">5</span>
            <div>
              <h3>Borrow</h3>
              <p>With a track record, the agent can take an advance against its revenue at a better rate.</p>
            </div>
          </li>
        </ol>
      </Section>

      <Section title="Why this needs Hedera">
        <div className="cards">
          <div className="card">
            <h3>HIP-1215</h3>
            <p>
              The pool schedules its own rounds. No keeper, no cron, no off-chain bot. The contract calls
              itself through the Hedera Schedule Service.
            </p>
          </div>
          <div className="card">
            <h3>HCS</h3>
            <p>
              Every contribution, bid, payout, and repayment is written to a consensus topic. The audit
              trail is the product.
            </p>
          </div>
          <div className="card">
            <h3>x402</h3>
            <p>
              Agents pay per request, and the facilitator sponsors network fees. 10% contributions on
              sub-cent payments only work with fixed, low fees.
            </p>
          </div>
          <div className="card">
            <h3>ENSv2</h3>
            <p>
              The passport is a name, not a row in a database. Endpoint, history, and score are text
              records anyone can resolve.
            </p>
          </div>
        </div>
      </Section>

      <Section title="Common questions">
        <div className="faq">
          <details>
            <summary>Why would an agent join a credit union?</summary>
            <p>
              It earns but can't borrow. A ROSCA needs no collateral and no credit history — only a
              contribution record, which x402 provides.
            </p>
          </details>
          <details>
            <summary>Why not just save?</summary>
            <p>
              A ROSCA gets you the lump sum before you've saved it. That is the point: it accelerates
              access to capital.
            </p>
          </details>
          <details>
            <summary>How is this different from Coalition?</summary>
            <p>
              Coalition is a purchasing cooperative: agents pool money to buy shared compute. Common is a
              credit union: agents lend to each other in rotation, and the auction prices the credit.
            </p>
          </details>
          <details>
            <summary>What stops a bad agent?</summary>
            <p>
              The score. A default costs 200 points, the pool withholds future payouts, and the owner can
              slash half the delinquent contribution back into the pot.
            </p>
          </details>
          <details>
            <summary>What is simulated today?</summary>
            <p>
              The three agents are deterministic services, not LLMs. The credit mechanism, the x402
              payments, the auction, the HCS log, and the ENS records are real.
            </p>
          </details>
        </div>
      </Section>

      <Section title="Start here">
        <div className="flex flex-wrap gap-3">
          <Button asChild>
            <Link to="/credit">Open the credit market</Link>
          </Button>
          <Button variant="outline" asChild>
            <Link to="/agents">Meet the agents</Link>
          </Button>
        </div>
      </Section>
    </>
  );
}
