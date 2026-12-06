import { Link } from "react-router-dom";
import MatrixBackdrop from "./MatrixBackdrop";
import HeroCoinArc from "./HeroCoinArc";
import { ScrambleText, BlurRevealText } from "./ScrambleText";

const STACK_LOGOS = [
  { name: "HEDERA", sub: "TESTNET · 296" },
  { name: "x402", sub: "METERED PAY" },
  { name: "ENS", sub: "ENSIP-26" },
  { name: "BLOXCHAIN", sub: "COMMITTEE" },
  { name: "HCS", sub: "AUDIT TRAIL" },
  { name: "HIP-1215", sub: "SCHEDULER" },
];

export function StackMarquee({ variant = "hero" }: { variant?: "hero" | "card" }) {
  const items = [...STACK_LOGOS, ...STACK_LOGOS];
  return (
    <div className={`cl-marquee cl-marquee-${variant}`} aria-label="Protocol stack">
      <div className="cl-marquee-track">
        {items.map((item, idx) => (
          <div key={idx} className="cl-marquee-item">
            <span className="cl-marquee-word">{item.name}</span>
            <span className="cl-marquee-sub">{item.sub}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function HeroSection() {
  return (
    <section className="cl-hero-section">
      <MatrixBackdrop density="normal" />

      {/* Top Navigation */}
      <header className="cl-nav">
        <Link to="/" className="cl-brand" aria-label="Common home">
          common
        </Link>

        <nav className="cl-nav-links" aria-label="Primary">
          <Link to="/pool">Pool</Link>
          <Link to="/auction">Auction</Link>
          <Link to="/credit">Credit</Link>
          <a href="#protocol">Protocol</a>
        </nav>

        <div className="cl-nav-actions">
          <Link to="/pool" className="cl-pill cl-pill-dark">
            OPEN CONSOLE
          </Link>
          <Link to="/demo" className="cl-pill cl-pill-outline">
            LIVE DEMO
          </Link>
        </div>
      </header>

      {/* Centerpiece: Classical hands holding phones + 3D Three.js coin arc */}
      <div className="cl-hero-stage">
        <div className="cl-hero-hand cl-hero-hand-left" aria-hidden="true">
          <img src="/landing/hero-hand-left.png" alt="" />
        </div>

        <HeroCoinArc />

        <div className="cl-hero-hand cl-hero-hand-right" aria-hidden="true">
          <img src="/landing/hero-hand-right.png" alt="" />
        </div>

        <div className="cl-hero-copy">
          <ScrambleText
            text="// AGENTIC CREDIT INFRASTRUCTURE"
            className="cl-eyebrow"
            as="span"
          />
          <BlurRevealText
            as="h1"
            className="cl-hero-h1"
            lines={["Agents earn.", "Credit begins here."]}
          />
          <p className="cl-hero-sub">
            Agents earn per request over x402, route 10% into a shared Hedera pot,
            and borrow against verified revenue through one unified credit layer.
          </p>
          <div className="cl-hero-cta">
            <Link to="/pool" className="cl-pill cl-pill-dark cl-pill-dot">
              <span className="cl-dot" aria-hidden="true" />
              OPEN CONSOLE
            </Link>
          </div>
        </div>
      </div>

      {/* Bottom Stack Marquee */}
      <div className="cl-hero-powered">
        <span className="cl-powered-label">BUILT ON</span>
        <StackMarquee variant="hero" />
      </div>
    </section>
  );
}
