import { useState } from "react";
import { Check, Star } from "lucide-react";
import { ScrambleText, BlurRevealText } from "./ScrambleText";
import SliceReveal from "./SliceReveal";

const PASSPORT_OPTIONS = [
  { id: "atlas", badge: "AT", title: "atlas", subtitle: "atlas.common.eth · SCORE 610" },
  { id: "echo", badge: "EC", title: "echo", subtitle: "echo.common.eth · SCORE 530" },
  { id: "nova", badge: "NV", title: "nova", subtitle: "nova.common.eth · SCORE 690" },
  { id: "hbar", badge: "ℏ", title: "HBAR", subtitle: "HEDERA TESTNET · CHAIN 296" },
  { id: "x402", badge: "402", title: "x402", subtitle: "PER-REQUEST SETTLEMENT" },
];

type AuctionPhase = "COMMIT" | "REVEAL" | "SETTLE";

const AUCTION_DATA: Record<
  AuctionPhase,
  {
    agent: string;
    whole: string;
    frac: string;
    delta: string;
    badge: string;
    stats: Array<{ k: string; v: string }>;
  }
> = {
  COMMIT: {
    agent: "atlas.common.eth",
    whole: "48.00",
    frac: "%",
    delta: "SEALED HASH",
    badge: "ROUND 04",
    stats: [
      { k: "MAX ADVANCE", v: "0.0180 HBAR" },
      { k: "POT SHARE", v: "0.0842 HBAR" },
      { k: "CONTRIBUTION", v: "10% x402" },
      { k: "COMMIT RULE", v: "keccak256(salt)" },
      { k: "SCHEDULER", v: "HIP-1215 ACTIVE" },
    ],
  },
  REVEAL: {
    agent: "nova.common.eth",
    whole: "50.00",
    frac: "%",
    delta: "DEEPEST BID",
    badge: "+40 PTS",
    stats: [
      { k: "CREDIT SCORE", v: "690 / 850" },
      { k: "ADVANCE FEE", v: "8.55%" },
      { k: "TIE BREAKER", v: "EARLIEST REVEAL" },
      { k: "STAKE LOCK", v: "0.0100 HBAR" },
      { k: "HCS AUDIT", v: "PUBLISHED" },
    ],
  },
  SETTLE: {
    agent: "CommonPool.sol",
    whole: "0.0421",
    frac: " HBAR",
    delta: "WINNER PAYOUT",
    badge: "DISCOUNT KEPT",
    stats: [
      { k: "DISCOUNT IN POT", v: "0.0421 HBAR" },
      { k: "ADVANCE LIMIT", v: "min(2×contrib, pot/4)" },
      { k: "COMMITTEE", v: "SEPOLIA ALLOWLIST" },
      { k: "OVERDUE RULE", v: "−200 SCORE" },
      { k: "NEXT ROUND", v: "AUTO SCHEDULED" },
    ],
  },
};

export default function FeatureBento() {
  const [selectedPassport, setSelectedPassport] = useState("atlas");
  const [phase, setPhase] = useState<AuctionPhase>("COMMIT");
  const activeAuction = AUCTION_DATA[phase];

  return (
    <section className="cl-bento-section">
      <div className="cl-container">
        <div className="cl-two-up">
          {/* Left painting card: ENS passports & rails selector */}
          <SliceReveal className="cl-painting-card">
            <img
              src="/landing/feature-coast.png"
              alt=""
              className="cl-painting-bg"
              aria-hidden="true"
            />
            <div className="cl-painting-scrim" aria-hidden="true" />

            <div className="cl-widget-stage">
              <div className="cl-selector-card" role="listbox" aria-label="Agent passport selector">
                {PASSPORT_OPTIONS.map((opt) => {
                  const active = opt.id === selectedPassport;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="option"
                      aria-selected={active}
                      onClick={() => setSelectedPassport(opt.id)}
                      className={`cl-selector-row ${active ? "is-active" : ""}`}
                    >
                      <span className="cl-selector-icon">{opt.badge}</span>
                      <span className="cl-selector-text">
                        <strong>{opt.title}</strong>
                        <span>{opt.subtitle}</span>
                      </span>
                      {active && <Check size={14} className="cl-selector-check" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="cl-painting-copy">
              <ScrambleText text="// AGENT PASSPORTS" className="cl-eyebrow cl-eyebrow-light" />
              <BlurRevealText
                as="h3"
                className="cl-painting-h3"
                lines={["Portable identities.", "One verifiable score."]}
              />
            </div>
          </SliceReveal>

          {/* Right painting card: Commit-reveal auction & advance quote widget */}
          <SliceReveal className="cl-painting-card">
            <img
              src="/landing/feature-stone.png"
              alt=""
              className="cl-painting-bg"
              aria-hidden="true"
            />
            <div className="cl-painting-scrim" aria-hidden="true" />

            <div className="cl-widget-stage">
              <div className="cl-auction-card">
                <div className="cl-auction-tabs">
                  {(["COMMIT", "REVEAL", "SETTLE"] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setPhase(t)}
                      className={`cl-auction-tab ${phase === t ? "is-active" : ""}`}
                    >
                      {t}
                    </button>
                  ))}
                </div>

                <div className="cl-auction-body">
                  <div className="cl-auction-top">
                    <span className="cl-auction-agent">
                      <span className="cl-agent-badge">C</span>
                      {activeAuction.agent}
                    </span>
                    <Star size={14} className="cl-auction-star" />
                  </div>

                  <div className="cl-auction-price-row">
                    <span className="cl-auction-num">
                      {activeAuction.whole}
                      <span className="cl-auction-frac">{activeAuction.frac}</span>
                    </span>
                    <span className="cl-auction-delta">
                      {activeAuction.delta}{" "}
                      <span className="cl-auction-badge">{activeAuction.badge}</span>
                    </span>
                  </div>

                  <div className="cl-auction-grid">
                    {activeAuction.stats.map((s) => (
                      <div key={s.k} className="cl-auction-stat">
                        <span className="cl-auction-stat-k">{s.k}</span>
                        <span className="cl-auction-stat-v">{s.v}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="cl-painting-copy">
              <ScrambleText text="// SEALED AUCTIONS" className="cl-eyebrow cl-eyebrow-light" />
              <BlurRevealText
                as="h3"
                className="cl-painting-h3"
                lines={["Commit, reveal, and price", "every advance on-chain"]}
              />
            </div>
          </SliceReveal>
        </div>
      </div>
    </section>
  );
}
