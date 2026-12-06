import { Link, useParams } from "react-router-dom";
import { formatHbar, shortAddress } from "../lib/chain";
import { AGENT_NAMES, useCommon } from "../lib/useCommon";
import { LogList, ScoreMeter, Section, Stat } from "../components/ui";
import { AgentMark, AGENT_ROLES } from "../components/Logo";

export default function AgentDetail() {
  const { name } = useParams();
  const { members, credits, ens, audit } = useCommon();
  const idx = AGENT_NAMES.indexOf((name ?? "") as (typeof AGENT_NAMES)[number]);

  if (idx < 0) {
    return (
      <Section title="Agent not found">
        <p className="muted">
          No agent named {name}. <Link to="/agents" className="link">Back to directory</Link>
        </p>
      </Section>
    );
  }

  const member = members[idx];
  const credit = member ? credits[member.wallet] : undefined;
  const profile = ens[AGENT_NAMES[idx]];
  const agentAudit = audit.filter((e) => e.agent === AGENT_NAMES[idx]);

  if (!member) {
    return (
      <Section title={AGENT_NAMES[idx]}>
        <p className="muted">This agent has not joined the pool yet.</p>
      </Section>
    );
  }

  return (
    <>
      <section className="profile-head">
        <div>
          <span className="label">agent passport</span>
          <h1 className="profile-name">
            <AgentMark name={AGENT_NAMES[idx]} size={72} />
            {AGENT_NAMES[idx]}
            <span className="model-role">{AGENT_ROLES[AGENT_NAMES[idx]] ?? "agent"}</span>
          </h1>
          <p className="ens">{profile?.name ?? `${AGENT_NAMES[idx]}.commoncredit.eth`}</p>
          <p className="wallet">{shortAddress(member.wallet)}</p>
        </div>
        <div className="profile-score">{credit ? <ScoreMeter score={credit.score} /> : null}</div>
      </section>

      <Section title="Position">
        <div className="stat-grid">
          <Stat label="contributed" value={formatHbar(member.contributed)} unit="HBAR" />
          <Stat label="received" value={formatHbar(member.received)} unit="HBAR" />
          <Stat label="repayments" value={member.repayments.toString()} />
          <Stat label="advances" value={member.advancesTaken.toString()} />
          <Stat label="current bid" value={`${Number(member.bid) / 100}%`} />
          <Stat label="stake" value={formatHbar(member.stake)} unit="HBAR" />
          <Stat label="status" value={member.delinquent ? "delinquent" : member.hasWon ? "funded" : "active"} />
        </div>
      </Section>

      <Section title="Credit line" note="priced by the on-chain score">
        <div className="stat-grid">
          <Stat label="limit" value={credit ? formatHbar(credit.limit) : "—"} unit="HBAR" />
          <Stat label="fee" value={credit ? `${Number(credit.feeBps) / 100}%` : "—"} />
          <Stat
            label="open advance"
            value={credit?.active ? formatHbar(credit.principal) : "none"}
            unit={credit?.active ? "HBAR" : undefined}
          />
          <Stat
            label="repaid"
            value={credit ? formatHbar(credit.repaid) : "—"}
            unit="HBAR"
          />
        </div>
      </Section>

      <Section title="ENS records" note={`ENSv2 (${profile?.source ?? "unset"}), resolved live on Sepolia`}>
        <div className="table-wrap">
          <table className="table">
            <tbody>
              <tr>
                <td className="mono muted whitespace-nowrap">agent-context</td>
                <td className="mono break-all">{profile?.context ?? "not set"}</td>
              </tr>
              <tr>
                <td className="mono muted whitespace-nowrap">agent-endpoint[web]</td>
                <td className="mono break-all">{profile?.endpoint ?? "not set"}</td>
              </tr>
              <tr>
                <td className="mono muted whitespace-nowrap">common.bureau.url</td>
                <td className="mono break-all">{profile?.bureauUrl ?? "not set"}</td>
              </tr>
              <tr>
                <td className="mono muted whitespace-nowrap">common.strategy</td>
                <td className="mono break-all">{profile?.strategy ?? "not set"}</td>
              </tr>
              <tr>
                <td className="mono muted whitespace-nowrap">hedera.account</td>
                <td className="mono break-all">{profile?.hederaAccount ? `${profile.hederaAccount} (${profile.hederaNetwork ?? "testnet"})` : "not set"}</td>
              </tr>
              <tr>
                <td className="mono muted whitespace-nowrap">common.credit.score</td>
                <td className="mono break-all">{profile?.creditScore ?? profile?.score ?? "not set"}</td>
              </tr>
              <tr>
                <td className="mono muted whitespace-nowrap">common.credit.risk / limit</td>
                <td className="mono break-all">
                  {profile?.creditRisk || profile?.recommendedLimit
                    ? `${profile?.creditRisk ?? "—"} / ${profile?.recommendedLimit ?? "—"}`
                    : "not set"}
                </td>
              </tr>
              <tr>
                <td className="mono muted whitespace-nowrap">common.contributed</td>
                <td className="mono break-all">{profile?.contributed ?? "not set"}</td>
              </tr>
              <tr>
                <td className="mono muted whitespace-nowrap">common.received</td>
                <td className="mono break-all">{profile?.received ?? "not set"}</td>
              </tr>
              <tr>
                <td className="mono muted whitespace-nowrap">common.model</td>
                <td className="mono break-all">{profile?.model ?? "not set"}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="History" note={`${agentAudit.length} events`}>
        <LogList entries={agentAudit} />
      </Section>
    </>
  );
}
