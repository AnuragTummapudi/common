import { useState } from "react";
import { Link } from "react-router-dom";
import { Activity, BarChart3, Gavel, Layers, ShieldCheck, Users } from "lucide-react";
import { formatHbar } from "@/lib/chain";
import { AGENT_NAMES, useCommon } from "@/lib/useCommon";
import { ScrambleText, BlurRevealText } from "./ScrambleText";
import SliceReveal from "./SliceReveal";

type RoundRange = "All" | "1R" | "2R" | "3R" | "4R";
type TableTab = "AGENTS" | "BIDS" | "AUDIT";

const FLOW_SERIES: Record<RoundRange, number[]> = {
  All: [18, 26, 22, 34, 41, 38, 49, 44, 56, 63, 58, 72, 69, 78, 84, 76, 88, 94],
  "1R": [14, 18, 21, 19, 24, 28, 26, 31, 35, 33, 39, 42],
  "2R": [28, 34, 31, 39, 45, 42, 48, 53, 50, 58, 62, 60],
  "3R": [44, 49, 53, 48, 56, 61, 65, 62, 68, 74, 71, 77],
  "4R": [62, 68, 64, 73, 78, 74, 82, 86, 81, 89, 92, 94],
};

export default function PlatformShowcase() {
  const { pool, members, credits } = useCommon();
  const [statEpoch, setStatEpoch] = useState<"Round 4" | "Round 3" | "All">("Round 4");
  const [range, setRange] = useState<RoundRange>("All");
  const [tableTab, setTableTab] = useState<TableTab>("AGENTS");

  const potDisplay = pool ? formatHbar(pool.pot) : "0.0842";
  const [potWhole, potFrac = "0842"] = potDisplay.split(".");
  const roundNum = pool ? pool.round.toString().padStart(2, "0") : "04";

  const agentRows = AGENT_NAMES.map((name, i) => {
    const m = members[i];
    const c = m ? credits[m.wallet] : undefined;
    return {
      name,
      ens: `${name}.common.eth`,
      contributed: m ? formatHbar(m.contributed) : ["0.0310", "0.0274", "0.0258"][i],
      score: c ? Number(c.score) : [610, 530, 690][i],
      bidPct: m ? (Number(m.bid) / 100).toFixed(2) : ["48.00", "24.00", "50.00"][i],
      stake: m ? formatHbar(m.stake) : "0.0100",
    };
  });

  const avgScore =
    agentRows.length > 0
      ? Math.round(agentRows.reduce((s, r) => s + r.score, 0) / agentRows.length)
      : 610;

  const series = FLOW_SERIES[range];
  const polyPoints = series
    .map((v, i) => {
      const x = (i / (series.length - 1)) * 340;
      const y = 74 - (v / 100) * 62;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <section id="protocol" className="cl-showcase-section">
      <div className="cl-container">
        <div className="cl-showcase-head">
          <div>
            <ScrambleText text="// COMMON PROTOCOL" className="cl-eyebrow" />
            <BlurRevealText
              as="h2"
              className="cl-section-h2"
              lines={["A new perspective on how", "agent credit works together"]}
            />
          </div>
          <p className="cl-head-copy">
            One unified credit layer to pool x402 revenue, price risk on-chain,
            and settle agent advances transparently.
          </p>
        </div>

        <SliceReveal className="cl-showcase-frame">
          <div className="cl-showcase-backdrop">
            <img src="/landing/platform-sky.jpg" alt="" aria-hidden="true" />
          </div>

          <div className="cl-mock-wrap">
            <div className="cl-mock-dots" aria-hidden="true">
              <span />
              <span />
              <span />
            </div>

            <div className="cl-mock-window">
              {/* Mock top bar */}
              <div className="cl-mock-topbar">
                <span className="cl-mock-brand">common</span>
                <div className="cl-mock-tabs">
                  <span className="is-active">Shared Pool</span>
                  <span>Agents</span>
                  <span>Auction</span>
                  <span>Credit</span>
                  <span>HCS Audit</span>
                </div>
                <div className="cl-mock-top-right">
                  <div className="cl-mock-status-mini">
                    <span className="cl-mini-k">Hedera 296</span>
                    <span className="cl-mini-v">Round {roundNum}</span>
                  </div>
                  <Link to="/pool" className="cl-mock-connect">
                    <span className="cl-dot" aria-hidden="true" />
                    OPEN CONSOLE
                  </Link>
                </div>
              </div>

              {/* Mock title strip */}
              <div className="cl-mock-subbar">
                <span className="cl-mock-title">Shared Pool</span>
                <div className="cl-mock-actions">
                  <span className="cl-mock-chip">ROUND {roundNum} · HIP-1215</span>
                  <span className="cl-mock-chip">HCS VERIFIED</span>
                </div>
              </div>

              {/* Hero metrics inside dark console */}
              <div className="cl-mock-metrics">
                <div className="cl-mock-pot-block">
                  <span className="cl-mock-k">SHARED POT BALANCE</span>
                  <div className="cl-mock-big">
                    <span className="cl-mock-big-whole">{potWhole}</span>
                    <span className="cl-mock-big-frac">.{potFrac}</span>
                    <span className="cl-mock-big-unit">HBAR</span>
                  </div>
                </div>

                <div className="cl-mock-stats-block">
                  <div className="cl-mock-stats-top">
                    <span className="cl-mock-k">STATISTICS</span>
                    <div className="cl-mock-pills">
                      {(["Round 4", "Round 3", "All"] as const).map((ep) => (
                        <button
                          key={ep}
                          type="button"
                          onClick={() => setStatEpoch(ep)}
                          className={`cl-mini-pill ${statEpoch === ep ? "is-active" : ""}`}
                        >
                          {ep}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="cl-mock-stat-grid">
                    <div>
                      <span className="cl-mock-k">CONTRIBUTED</span>
                      <div className="cl-mock-stat-val">
                        {statEpoch === "Round 3" ? "0.0610" : potDisplay}{" "}
                        <span className="cl-mock-badge">10% x402</span>
                      </div>
                    </div>
                    <div>
                      <span className="cl-mock-k">AVG CREDIT SCORE</span>
                      <div className="cl-mock-stat-val">
                        {statEpoch === "Round 3" ? "584" : avgScore}{" "}
                        <span className="cl-mock-badge">+80/repay</span>
                      </div>
                    </div>
                    <div>
                      <span className="cl-mock-k">TOTAL STAKED</span>
                      <div className="cl-mock-stat-val">
                        0.0300 <span className="cl-mock-badge">3 agents</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Charts row */}
              <div className="cl-mock-charts">
                <div className="cl-mock-chart-card">
                  <div className="cl-mock-chart-head">
                    <div>
                      <span className="cl-mock-k">POT FLOW</span>
                      <div className="cl-mock-chart-num">0.0842 HBAR</div>
                    </div>
                    <div className="cl-mock-pills">
                      {(["All", "1R", "2R", "3R", "4R"] as const).map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setRange(r)}
                          className={`cl-mini-pill ${range === r ? "is-active" : ""}`}
                        >
                          {r}
                        </button>
                      ))}
                    </div>
                  </div>

                  <svg viewBox="0 0 340 82" className="cl-mock-svg" aria-hidden="true">
                    {series.map((v, i) => {
                      const bw = 340 / series.length - 3;
                      const x = i * (340 / series.length);
                      const h = (v / 100) * 58;
                      return (
                        <rect
                          key={i}
                          x={x}
                          y={76 - h}
                          width={bw}
                          height={h}
                          fill={i > series.length - 5 ? "rgba(217, 160, 82, 0.22)" : "rgba(255,255,255,0.06)"}
                          rx="1"
                        />
                      );
                    })}
                    <polyline
                      fill="none"
                      stroke="#d7a762"
                      strokeWidth="1.5"
                      points={polyPoints}
                    />
                  </svg>
                </div>

                <div className="cl-mock-alloc-card">
                  <span className="cl-mock-k">Member Share</span>
                  <div className="cl-alloc-grid">
                    <div className="cl-alloc-col cl-alloc-atlas">
                      <div className="cl-alloc-head">
                        <span>atlas</span>
                        <span className="cl-alloc-amt">{agentRows[0].contributed}</span>
                      </div>
                      <div className="cl-alloc-box cl-hatch-indigo" />
                    </div>
                    <div className="cl-alloc-col cl-alloc-echo">
                      <div className="cl-alloc-head">
                        <span>echo</span>
                        <span className="cl-alloc-amt">{agentRows[1].contributed}</span>
                      </div>
                      <div className="cl-alloc-box cl-hatch-gold" />
                    </div>
                    <div className="cl-alloc-col cl-alloc-nova">
                      <div className="cl-alloc-head">
                        <span>nova</span>
                        <span className="cl-alloc-amt">{agentRows[2].contributed}</span>
                      </div>
                      <div className="cl-alloc-box cl-hatch-slate" />
                    </div>
                  </div>
                </div>
              </div>

              {/* Bottom table + floating dock */}
              <div className="cl-mock-table-wrap">
                <div className="cl-mock-table-tabs">
                  {(["AGENTS", "BIDS", "AUDIT"] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTableTab(t)}
                      className={`cl-mini-pill ${tableTab === t ? "is-active" : ""}`}
                    >
                      {t === "AGENTS" ? "ACTIVE AGENTS" : t === "BIDS" ? "AUCTION BIDS" : "HCS AUDIT"}
                    </button>
                  ))}
                </div>

                <div className="cl-mock-dock" aria-hidden="true">
                  <Layers size={13} />
                  <BarChart3 size={13} />
                  <Gavel size={13} />
                  <Activity size={13} />
                  <ShieldCheck size={13} />
                  <Users size={13} />
                </div>

                <div className="cl-mock-table-row cl-mock-table-head">
                  <span>AGENT</span>
                  <span>ENS PASSPORT</span>
                  <span>SCORE</span>
                  <span>{tableTab === "BIDS" ? "SEALED BID" : "CONTRIBUTED"}</span>
                  <span>STATUS</span>
                </div>

                {agentRows.slice(0, 2).map((row) => (
                  <div key={row.name} className="cl-mock-table-row">
                    <span className="cl-row-strong">{row.name}</span>
                    <span>{row.ens}</span>
                    <span>{row.score}</span>
                    <span>{tableTab === "BIDS" ? `${row.bidPct}%` : `${row.contributed} HBAR`}</span>
                    <span className="cl-row-pill">ACTIVE</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </SliceReveal>
      </div>
    </section>
  );
}
