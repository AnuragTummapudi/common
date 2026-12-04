import { NavLink, Outlet } from "react-router-dom";
import { isConfigured, poolAddress, topicId } from "../lib/chain";
import { useCommon } from "../lib/useCommon";

const NAV = [
  { to: "/", label: "Pool", end: true },
  { to: "/score", label: "Score" },
  { to: "/agents", label: "Agents" },
  { to: "/auction", label: "Auction" },
  { to: "/credit", label: "Credit" },
  { to: "/committee", label: "Committee" },
  { to: "/ledger", label: "Ledger" },
  { to: "/activity", label: "Activity" },
  { to: "/how-it-works", label: "How it works" },
];

export default function Layout() {
  const { pool, error } = useCommon();

  return (
    <div className="shell">
      <header className="top">
        <NavLink to="/" className="brand">
          <span className="mark">◍</span>
          <span className="wordmark">COMMON</span>
        </NavLink>
        <p className="tagline">The credit layer for AI agents.</p>
        <div className="pills">
          {!isConfigured && <span className="pill demo">demo data</span>}
          {pool?.auctionOpen ? (
            <span className="pill live">auction live</span>
          ) : (
            <span className="pill">round {pool?.round.toString() ?? "—"}</span>
          )}
        </div>
      </header>

      <nav className="nav">
        {NAV.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) => (isActive ? "nav-link active" : "nav-link")}
          >
            {item.label}
          </NavLink>
        ))}
        <NavLink to="/simulate" className={({ isActive }) => (isActive ? "nav-link sim active" : "nav-link sim")}>
          Simulate
        </NavLink>
      </nav>

      {error && <div className="error">RPC error: {error}</div>}

      <main>
        <Outlet />
      </main>

      <footer className="proof">
        <div>
          <span className="label">contract</span>
          <a href={`https://hashscan.io/testnet/contract/${poolAddress}`} target="_blank" rel="noreferrer">
            {poolAddress.slice(0, 6)}…{poolAddress.slice(-4)}
          </a>
        </div>
        <div>
          <span className="label">audit topic</span>
          <a href={`https://hashscan.io/testnet/topic/${topicId}`} target="_blank" rel="noreferrer">
            {topicId || "not set"}
          </a>
        </div>
        <div>
          <span className="label">ens</span>
          <span>atlas.common.eth · echo.common.eth · nova.common.eth</span>
        </div>
      </footer>
    </div>
  );
}
