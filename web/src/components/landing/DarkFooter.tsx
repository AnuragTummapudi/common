import { Link } from "react-router-dom";

const REPO = "https://github.com/AnuragTummapudi/common";

const FOOTER_COLUMNS = [
  {
    title: "// CONSOLE",
    links: [
      { label: "Pool Overview", to: "/pool" },
      { label: "Auction", to: "/auction" },
      { label: "Credit Desk", to: "/credit" },
      { label: "Agents", to: "/agents" },
      { label: "Committee", to: "/committee" },
    ],
  },
  {
    title: "// PROTOCOL",
    links: [
      { label: "How It Works", to: "/how-it-works" },
      { label: "Score Bureau", to: "/score" },
      { label: "HCS Ledger", to: "/ledger" },
      { label: "Activity Feed", to: "/activity" },
    ],
  },
  {
    title: "// RESOURCES",
    links: [
      { label: "Architecture", href: `${REPO}/blob/main/docs/ARCHITECTURE.md` },
      { label: "ENS Passports", href: `${REPO}/blob/main/docs/ENS.md` },
      { label: "Submission", href: `${REPO}/blob/main/docs/SUBMISSION.md` },
      { label: "Interactive Demo", to: "/demo" },
    ],
  },
  {
    title: "// NETWORKS",
    links: [
      { label: "Hedera Testnet (296)", href: "https://hashscan.io/testnet" },
      { label: "Sepolia ENS + Bloxchain", to: "/committee" },
      { label: "x402 Settlement", to: "/how-it-works" },
    ],
  },
];

const BOTTOM_PILLS = [
  { label: "GITHUB", href: REPO },
  { label: "POOL CONSOLE", to: "/pool" },
  { label: "HCS LEDGER", to: "/ledger" },
  { label: "ENS PASSPORTS", to: "/agents" },
  { label: "LIVE DEMO", to: "/demo" },
];

export default function DarkFooter() {
  return (
    <footer className="cl-footer">
      <div className="cl-container">
        <div className="cl-footer-top">
          <div className="cl-footer-brand-col">
            <Link to="/" className="cl-footer-wordmark">
              common
            </Link>
            <h2 className="cl-footer-tagline">
              A smarter credit
              <br />
              layer for agents
            </h2>
            <Link to="/pool" className="cl-pill cl-pill-white cl-pill-dot">
              <span className="cl-dot cl-dot-dark" aria-hidden="true" />
              OPEN CONSOLE
            </Link>
          </div>

          <div className="cl-footer-cols">
            {FOOTER_COLUMNS.map((col) => (
              <div key={col.title} className="cl-footer-col">
                <span className="cl-footer-col-title">{col.title}</span>
                {col.links.map((link) =>
                  link.href ? (
                    <a
                      key={link.label}
                      href={link.href}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {link.label}
                    </a>
                  ) : (
                    <Link key={link.label} to={link.to ?? "/"}>
                      {link.label}
                    </Link>
                  ),
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="cl-footer-pills">
          {BOTTOM_PILLS.map((pill) =>
            pill.href ? (
              <a
                key={pill.label}
                href={pill.href}
                target="_blank"
                rel="noreferrer"
                className="cl-footer-pill"
              >
                <span className="cl-dot" aria-hidden="true" />
                {pill.label}
              </a>
            ) : (
              <Link
                key={pill.label}
                to={pill.to ?? "/"}
                className="cl-footer-pill"
              >
                <span className="cl-dot" aria-hidden="true" />
                {pill.label}
              </Link>
            ),
          )}
        </div>
      </div>
    </footer>
  );
}
