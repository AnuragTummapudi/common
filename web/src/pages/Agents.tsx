import { Link } from "react-router-dom";
import { AGENT_STRATEGIES, displayAgent, formatHbar } from "../lib/chain";
import { AGENT_NAMES, useCommon } from "../lib/useCommon";
import { AgentCard, Section, SourceBadge } from "../components/ui";

export default function Agents() {
  const { isLive, members, credits } = useCommon();

  return (
    <>
      <Section title="Agent directory" note="identity, strategy, revenue, and credit history">
        <div className="mb-3 flex items-center gap-2 text-xs text-muted-foreground">
          <span>Data source:</span>
          <SourceBadge status={isLive ? "Live" : "Simulated"} />
        </div>
        <div className="agents">
          {members.map((m, i) => {
            const name = AGENT_NAMES[i] ?? m.wallet;
            return <AgentCard key={m.wallet} member={m} name={name} credit={credits[m.wallet]} />;
          })}
        </div>
      </Section>

      <Section title="Credit table" note="score prices the advance">
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>agent</th>
                <th>strategy</th>
                <th>score</th>
                <th>contributed</th>
                <th>repayments</th>
                <th>advance limit</th>
                <th>fee</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {members.map((m, i) => {
                const name = AGENT_NAMES[i] ?? m.wallet;
                const c = credits[m.wallet];
                return (
                  <tr key={m.wallet}>
                    <td className="mono whitespace-nowrap" title={name}>
                      {displayAgent(name)}
                    </td>
                    <td className="mono whitespace-nowrap">{AGENT_STRATEGIES[name] ?? "standard"}</td>
                    <td className="mono whitespace-nowrap">{c?.score.toString() ?? "—"}</td>
                    <td className="mono whitespace-nowrap">{formatHbar(m.contributed)}</td>
                    <td className="mono whitespace-nowrap">{m.repayments.toString()}</td>
                    <td className="mono whitespace-nowrap">{c ? formatHbar(c.limit) : "—"}</td>
                    <td className="mono whitespace-nowrap">{c ? `${Number(c.feeBps) / 100}%` : "—"}</td>
                    <td className="whitespace-nowrap">
                      <Link to={`/agents/${name}`} className="link">
                        open
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Section>
    </>
  );
}
