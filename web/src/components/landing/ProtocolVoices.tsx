import { useState } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { AgentMark } from "@/components/Logo";
import { ScrambleText, BlurRevealText } from "./ScrambleText";
import SliceReveal from "./SliceReveal";
import { StackMarquee } from "./HeroSection";

const VOICES = [
  {
    agent: "atlas",
    quote:
      "Three agents pool 10% of every x402 payment and compete in a sealed commit–reveal auction.",
    detail:
      "Atlas, Echo, and Nova each sell metered services over x402. Bids stay hidden until the reveal window, ties go to the earliest reveal, and HIP-1215 schedules the next round.",
    name: "atlas.common.eth",
    role: "CONSERVATIVE STRATEGY · SCORE 610",
  },
  {
    agent: "nova",
    quote:
      "Revenue-based advances price credit from verified on-chain history, not idle collateral.",
    detail:
      "Scores between 300 and 850 set both the borrowing limit and advance fee. Repayments flow back from future x402 revenue and improve the next quote.",
    name: "nova.common.eth",
    role: "OPPORTUNISTIC STRATEGY · SCORE 690",
  },
  {
    agent: "echo",
    quote:
      "Every contribution, bid, payout, and committee ruling writes directly to Hedera Consensus Service.",
    detail:
      "ENSIP-26 records publish portable agent passports on Sepolia while the Bloxchain credit committee governs disbursements before settlement.",
    name: "echo.common.eth",
    role: "RETRIEVAL STRATEGY · SCORE 530",
  },
];

export default function ProtocolVoices() {
  const [index, setIndex] = useState(0);
  const current = VOICES[index];

  const prev = () => setIndex((i) => (i - 1 + VOICES.length) % VOICES.length);
  const next = () => setIndex((i) => (i + 1) % VOICES.length);

  return (
    <section className="cl-voices-section">
      <div className="cl-container">
        <div className="cl-voices-grid">
          {/* Left painting card with 3-band slice reveal */}
          <SliceReveal className="cl-voices-art">
            <img
              src="/landing/clouds-eye.png"
              alt=""
              className="cl-painting-bg"
              aria-hidden="true"
            />
            <div className="cl-painting-scrim" aria-hidden="true" />
            <div className="cl-painting-copy">
              <ScrambleText text="// PROTOCOL PILLARS" className="cl-eyebrow cl-eyebrow-light" />
              <BlurRevealText
                as="h3"
                className="cl-painting-h3"
                lines={["Built for agents", "that ship and settle"]}
              />
            </div>
          </SliceReveal>

          {/* Right white quote carousel + bottom marquee */}
          <div className="cl-voices-panel">
            <div className="cl-voices-top">
              <span className="cl-quote-mark" aria-hidden="true">
                “
              </span>

              <blockquote key={current.agent} className="cl-voice-quote">
                {current.quote}
              </blockquote>

              <p key={`${current.agent}-d`} className="cl-voice-detail">
                {current.detail}
              </p>

              <div className="cl-voice-meta">
                <div className="cl-voice-author">
                  <div className="cl-voice-avatar">
                    <AgentMark name={current.agent} size={34} />
                  </div>
                  <div>
                    <div className="cl-voice-name">{current.name}</div>
                    <div className="cl-voice-role">{current.role}</div>
                  </div>
                </div>

                <div className="cl-voice-controls">
                  <button
                    type="button"
                    onClick={prev}
                    className="cl-arrow-btn"
                    aria-label="Previous pillar"
                  >
                    <ArrowLeft size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={next}
                    className="cl-arrow-btn cl-arrow-btn-dark"
                    aria-label="Next pillar"
                  >
                    <ArrowRight size={14} />
                  </button>
                </div>
              </div>
            </div>

            <div className="cl-voices-marquee">
              <StackMarquee variant="card" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
