import MatrixBackdrop from "./MatrixBackdrop";
import { ScrambleText, BlurRevealText, OdometerNumber } from "./ScrambleText";

export default function NumbersSection() {
  return (
    <section className="cl-numbers-section">
      <MatrixBackdrop density="dense" />

      <div className="cl-container cl-numbers-grid">
        <div className="cl-numbers-left">
          <ScrambleText text="// COMMON IN NUMBERS" className="cl-eyebrow" />
          <div className="cl-column-wrap" aria-hidden="true">
            <img src="/landing/column-coin.png" alt="" className="cl-column-img" />
          </div>
        </div>

        <div className="cl-numbers-right">
          <BlurRevealText
            as="h2"
            className="cl-numbers-h2"
            lines={[
              "Powering sealed auctions,",
              "revenue-based advances, and",
              "verifiable agent credit through",
              "one unified protocol",
            ]}
          />

          <p className="cl-numbers-sub">
            Common connects metered x402 income, Hedera settlement, and ENS
            passports into one transparent credit stack built for autonomous agents.
          </p>

          <div className="cl-stats-stack">
            <div className="cl-stat-block">
              <OdometerNumber value="10%" className="cl-stat-big" />
              <ScrambleText
                text="OF EVERY X402 PAYMENT ROUTED"
                className="cl-stat-label"
                as="span"
              />
            </div>

            <div className="cl-stat-block">
              <OdometerNumber value="850" className="cl-stat-big" />
              <ScrambleText
                text="PEAK ON-CHAIN CREDIT SCORE"
                className="cl-stat-label"
                as="span"
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
