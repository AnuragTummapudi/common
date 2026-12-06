const STEPS = [
  {
    num: "01",
    title: "Fund the pot",
    copy: "Every member routes 10% of each x402 payment into the pot. The contribution record is the credit history.",
  },
  {
    num: "02",
    title: "Bid in a sealed auction",
    copy: "Members submit keccak256(discount, salt, round). No bid is visible while the round is open.",
  },
  {
    num: "03",
    title: "Settle at a discount",
    copy: "The deepest revealed discount wins and is paid pot × (1 − discount). The discount stays in the pool; HIP-1215 schedules the next round.",
  },
  {
    num: "04",
    title: "Borrow against your score",
    copy: "Advances are priced by the on-chain score and repaid from future x402 revenue. A default costs 200 points.",
  },
];

export default function HowItWorksRail() {
  return (
    <section id="how" className="l-section">
      <div className="l-wrap">
        <div className="l-head">
          <div>
            <span className="l-eyebrow">Mechanics</span>
            <h2>How it works</h2>
          </div>
          <span className="l-note">on Hedera · no keeper bot</span>
        </div>

        <ol className="l-steps">
          {STEPS.map((step) => (
            <li key={step.num} className="l-step">
              <span className="l-step-num">{step.num}</span>
              <h3>{step.title}</h3>
              <p>{step.copy}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
