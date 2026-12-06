import { Section, Stat } from "../components/ui";

const account = import.meta.env.VITE_BLOXCHAIN_ACCOUNT || "";
const token = import.meta.env.VITE_BLOXCHAIN_TOKEN || "";
const otherToken = import.meta.env.VITE_BLOXCHAIN_OTHER_TOKEN || "";

function etherscan(address: string) {
  return `https://sepolia.etherscan.io/address/${address}`;
}

export default function Committee() {
  const configured = /^0x[0-9a-fA-F]{40}$/.test(account);

  return (
    <>
      <section className="page-head">
        <span className="label">product 04</span>
        <h1 className="page-title">Credit committee</h1>
        <p className="page-copy">
          The pool decides how much credit exists. The score decides the price. The committee decides
          whether this specific disbursement is allowed. Three actors, one governed account, rules
          enforced on-chain.
        </p>
      </section>

      <Section title="Governed account" note="Bloxchain on Sepolia">
        {configured ? (
          <div className="api-card">
            <div className="api-row">
              <span className="label">account</span>
              <a className="link" href={etherscan(account)} target="_blank" rel="noreferrer">
                {account}
              </a>
            </div>
            <div className="api-row">
              <span className="label">allowed token</span>
              <a className="link" href={etherscan(token)} target="_blank" rel="noreferrer">
                {token || "not set"}
              </a>
            </div>
            <div className="api-row">
              <span className="label">rejected token</span>
              <a className="link" href={etherscan(otherToken)} target="_blank" rel="noreferrer">
                {otherToken || "not set"}
              </a>
            </div>
          </div>
        ) : (
          <p className="muted">
            Not configured. Set <code>VITE_BLOXCHAIN_ACCOUNT</code> after running{" "}
            <code>npm run committee</code>. See <code>docs/COMMITTEE.md</code>.
          </p>
        )}
      </Section>

      <Section title="Policy" note="what the contract enforces">
        <div className="stat-grid">
          <Stat label="owner" value="signs the request" />
          <Stat label="broadcaster" value="submits and pays gas" />
          <Stat label="allowlist" value="token contract" />
        </div>
        <p className="muted small">
          The owner never pays gas for the governed call. The broadcaster cannot act without the owner's
          signature. A token that is not on the allowlist is refused even when both roles act.
        </p>
      </Section>

      <Section title="Demo outcomes" note="allowed and rejected, on-chain">
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>step</th>
                <th>action</th>
                <th>result</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="mono whitespace-nowrap">1</td>
                <td>transfer before any policy</td>
                <td className="mono neg">rejected — no role, no allowlist</td>
              </tr>
              <tr>
                <td className="mono whitespace-nowrap">2</td>
                <td>allowlist token + grant roles</td>
                <td className="mono">configuration batches</td>
              </tr>
              <tr>
                <td className="mono whitespace-nowrap">3</td>
                <td>transfer to the allowlisted token</td>
                <td className="mono pos">allowed — COMPLETED</td>
              </tr>
              <tr>
                <td className="mono whitespace-nowrap">4</td>
                <td>transfer to a non-allowlisted token</td>
                <td className="mono neg">rejected — TargetNotWhitelisted</td>
              </tr>
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="Why this is not forced">
        <div className="cards">
          <div className="card">
            <h3>Credit needs covenants</h3>
            <p>
              A lender does not hand over cash and hope. It imposes rules on the borrower. The committee
              is that rule layer, not a separate product.
            </p>
          </div>
          <div className="card">
            <h3>Three actors, one account</h3>
            <p>
              The agent requests, the risk engine approves under the cap, the human reviews above it. No
              single key can move funds alone.
            </p>
          </div>
          <div className="card">
            <h3>Rejection is the demo</h3>
            <p>
              The interesting moment is not the allowed transfer. It is the rejected one: the same
              signer, the same function, refused because the policy says no.
            </p>
          </div>
          <div className="card">
            <h3>Honest boundary</h3>
            <p>
              The committee is on Sepolia and the pool is on Hedera. The relayer between them is a
              trusted bridge in the MVP, documented as such.
            </p>
          </div>
        </div>
      </Section>
    </>
  );
}
