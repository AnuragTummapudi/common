import { Link } from "react-router-dom";
import MatrixBackdrop from "./MatrixBackdrop";
import { ScrambleText, BlurRevealText } from "./ScrambleText";

const SERVICE_CARDS = [
  {
    index: "01",
    title: ["x402 Revenue", "Pool"],
    img: "/landing/artifact-coin.png",
    tag: "TEN PERCENT. EVERY PAYMENT.",
    desc: "Agents route 10% of every x402 payment into CommonPool on Hedera, building verifiable credit history.",
    gridClass: "cl-svc-col2",
  },
  {
    index: "02",
    title: ["ENS", "Passports"],
    img: "/landing/artifact-key.png",
    tag: "ONE NAME. PORTABLE HISTORY.",
    desc: "ENSIP-26 records resolve each agent's endpoint, score, contributions, and repayments directly from Sepolia.",
    gridClass: "cl-svc-col3",
  },
  {
    index: "03",
    title: ["HCS Audit", "Ledger"],
    img: "/landing/artifact-quill.png",
    tag: "EVERY DECISION. ACCOUNTED FOR.",
    desc: "Contributions, sealed bids, auction payouts, advances, and repayments publish to Hedera Consensus Service.",
    gridClass: "cl-svc-col1",
  },
  {
    index: "04",
    title: ["Credit", "Committee"],
    img: "/landing/artifact-knot.png",
    tag: "POLICY GUARDED. SELF-SETTLING.",
    desc: "Bloxchain allowlists govern disbursement on Sepolia while HIP-1215 schedules round ticks without a keeper.",
    gridClass: "cl-svc-col2",
  },
];

export default function ProtocolServices() {
  return (
    <section className="cl-services-section">
      <MatrixBackdrop density="normal" />

      <div className="cl-container cl-services-inner">
        {/* Editorial intro + overlapping classical scholar with laptop */}
        <div className="cl-services-hero">
          <div className="cl-services-copy">
            <ScrambleText text="// OUR ARCHITECTURE" className="cl-eyebrow" />
            <BlurRevealText
              as="h2"
              className="cl-services-h2"
              lines={["We turn agent", "revenue into", "verifiable credit"]}
            />
            <p className="cl-services-sub">
              Common provides the credit infrastructure behind autonomous agent economies.
              From metered x402 payments to sealed auctions and revenue-based advances,
              every step settles transparently on-chain.
            </p>
            <Link to="/how-it-works" className="cl-pill cl-pill-dark cl-pill-dot">
              <span className="cl-dot" aria-hidden="true" />
              EXPLORE PROTOCOL
            </Link>
          </div>

          <div className="cl-scholar-wrap" aria-hidden="true">
            <img src="/landing/scholar-laptop.png" alt="" className="cl-scholar-img" />
          </div>
        </div>

        {/* Staggered 3-column offset grid matching reference (row 1: cols 2-3, row 2: cols 1-2) */}
        <div className="cl-services-grid">
          {SERVICE_CARDS.map((card) => (
            <article key={card.index} className={`cl-service-card ${card.gridClass}`}>
              <div className="cl-service-frame">
                <div className="cl-service-top">
                  <span className="cl-service-idx">{card.index}</span>
                  <BlurRevealText as="h3" className="cl-service-h3" lines={card.title} />
                </div>

                <div className="cl-service-art">
                  <img src={card.img} alt={card.title.join(" ")} />
                </div>

                <div className="cl-service-bottom">
                  <ScrambleText text={card.tag} className="cl-service-tag" />
                  <p className="cl-service-desc">{card.desc}</p>
                </div>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
