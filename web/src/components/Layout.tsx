import { useEffect, useRef } from "react";
import { NavLink, Outlet } from "react-router-dom";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { isConfigured, poolAddress, topicId } from "../lib/chain";
import { useCommon } from "../lib/useCommon";
import { CommonMark, SponsorStrip } from "./Logo";

gsap.registerPlugin(ScrollTrigger);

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
  const progressRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const ctx = gsap.context(() => {
      gsap.to(progressRef.current, {
        scaleX: 1,
        ease: "none",
        scrollTrigger: {
          trigger: document.body,
          start: "top top",
          end: "bottom bottom",
          scrub: true,
        },
      });
    });
    return () => ctx.revert();
  }, []);

  return (
    <div className="shell">
      <div className="scroll-progress" ref={progressRef} />

      <header className="top">
        <NavLink to="/" className="brand">
          <span className="mark">
            <CommonMark />
          </span>
          <span className="wordmark">Common</span>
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
      </nav>

      {error && <div className="error">RPC error: {error}</div>}

      <main>
        <Outlet />
      </main>

      <footer className="proof">
        <SponsorStrip />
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
