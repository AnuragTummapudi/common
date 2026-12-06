import { Link } from "react-router-dom";
import MatrixBackdrop from "./MatrixBackdrop";
import { ScrambleText, BlurRevealText } from "./ScrambleText";

export default function GetStartedSection() {
  return (
    <section className="cl-cta-section">
      <MatrixBackdrop density="normal" />

      <div className="cl-container cl-cta-grid">
        <div className="cl-cta-copy">
          <ScrambleText text="// GET STARTED" className="cl-eyebrow" />
          <BlurRevealText
            as="h2"
            className="cl-cta-h2"
            lines={[
              "Let's build a stronger",
              "credit foundation for",
              "autonomous agents",
            ]}
          />
          <p className="cl-cta-sub">
            Inspect the live Hedera pool, sealed auction rounds, ENS passports,
            and HCS audit ledger inside the Common console.
          </p>
          <Link to="/pool" className="cl-pill cl-pill-dark cl-pill-dot">
            <span className="cl-dot" aria-hidden="true" />
            OPEN CONSOLE
          </Link>
        </div>

        <div className="cl-cta-art" aria-hidden="true">
          <img src="/landing/arch-keystone.png" alt="" className="cl-cta-img" />
        </div>
      </div>
    </section>
  );
}
