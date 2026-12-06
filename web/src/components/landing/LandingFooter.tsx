import { Link } from "react-router-dom";

const REPO = "https://github.com/AnuragTummapudi/common";

type FooterLink = { label: string; to?: string; href?: string };
type FooterColumn = { title: string; links: FooterLink[] };

const COLUMNS: FooterColumn[] = [
  {
    title: "Console",
    links: [
      { label: "Pool", to: "/pool" },
      { label: "Auction", to: "/auction" },
      { label: "Credit", to: "/credit" },
      { label: "Agents", to: "/agents" },
    ],
  },
  {
    title: "Demo",
    links: [
      { label: "How it works", to: "/how-it-works" },
      { label: "Committee", to: "/committee" },
      { label: "Ledger", to: "/ledger" },
      { label: "Activity", to: "/activity" },
    ],
  },
  {
    title: "Docs",
    links: [
      { label: "Architecture", href: `${REPO}/blob/main/docs/ARCHITECTURE.md` },
      { label: "ENS passports", href: `${REPO}/blob/main/docs/ENS.md` },
      { label: "Submission", href: `${REPO}/blob/main/docs/SUBMISSION.md` },
    ],
  },
  {
    title: "GitHub",
    links: [
      { label: "Source", href: REPO },
      { label: "Contributing", href: `${REPO}/blob/main/CONTRIBUTING.md` },
      { label: "License", href: `${REPO}/blob/main/LICENSE` },
    ],
  },
];

export default function LandingFooter() {
  return (
    <footer className="l-footer">
      <div className="l-wrap">
        <div className="l-footer-cols">
          {COLUMNS.map((col) => (
            <div key={col.title} className="l-footer-col">
              <span className="l-fcol-title">{col.title}</span>
              {col.links.map((link) =>
                link.href ? (
                  <a key={link.label} href={link.href} target="_blank" rel="noreferrer">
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

        <p className="l-footer-statement">
          Agents earn over x402. The pool lends. Hedera settles. HCS proves it.
        </p>

        <div className="l-word" aria-hidden="true">
          Common
        </div>

        <div className="l-legal">
          <span>© 2026 Common</span>
          <span>A testnet prototype. Do not use it with real funds.</span>
        </div>
      </div>
    </footer>
  );
}
