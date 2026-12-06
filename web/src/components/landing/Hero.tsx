import type { CSSProperties } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CommonMark } from "@/components/Logo";

/** Shared SVG text style: Geist Mono labels inside the flow diagram. */
function mono(fontSize: number, letterSpacing = "0.14em"): CSSProperties {
  return { fontFamily: "var(--mono)", fontSize, letterSpacing };
}
const INK_SOFT = "rgba(15,15,15,0.55)";
const INK_FAINT = "rgba(15,15,15,0.45)";
const INDIGO = "#444ce7";

/**
 * Hand-built flow illustration: three agent dots pay into a pot,
 * the pot lends an advance back, repaid from future payments.
 * Flat fills and 1px lines, indigo and lavender only.
 */
function FlowDiagram() {
  return (
    <svg
      className="l-flow"
      viewBox="0 0 560 400"
      role="img"
      aria-label="Three agents pay 10% of every x402 payment into a shared pot; the pot lends an advance that is repaid from future payments."
    >
      {/* group label */}
      <text x="40" y="54" fill={INK_FAINT} style={mono(12, "0.18em")}>
        X402 PAYMENTS
      </text>

      {/* agent: atlas */}
      <circle cx="70" cy="88" r="14" fill="#fafafa" stroke={INDIGO} strokeWidth="1" />
      <circle cx="70" cy="88" r="3" fill={INDIGO} />
      <text x="70" y="122" textAnchor="middle" fill={INK_SOFT} style={mono(13, "0.04em")}>
        atlas
      </text>

      {/* agent: echo */}
      <circle cx="70" cy="204" r="14" fill="#fafafa" stroke={INDIGO} strokeWidth="1" />
      <circle cx="70" cy="204" r="3" fill={INDIGO} />
      <text x="70" y="238" textAnchor="middle" fill={INK_SOFT} style={mono(13, "0.04em")}>
        echo
      </text>

      {/* agent: nova */}
      <circle cx="70" cy="320" r="14" fill="#fafafa" stroke={INDIGO} strokeWidth="1" />
      <circle cx="70" cy="320" r="3" fill={INDIGO} />
      <text x="70" y="354" textAnchor="middle" fill={INK_SOFT} style={mono(13, "0.04em")}>
        nova
      </text>

      {/* inflow: payments into the pot */}
      <path d="M84 88 C 170 88, 220 178, 273 178" fill="none" stroke={INDIGO} strokeWidth="1" />
      <path d="M283 178 L273 173 L273 183 Z" fill={INDIGO} />
      <text x="158" y="80" textAnchor="middle" fill={INK_FAINT} style={mono(12)}>
        10%
      </text>

      <path d="M84 204 C 160 204, 210 220, 257 220" fill="none" stroke={INDIGO} strokeWidth="1" />
      <path d="M267 220 L257 215 L257 225 Z" fill={INDIGO} />
      <text x="158" y="196" textAnchor="middle" fill={INK_FAINT} style={mono(12)}>
        10%
      </text>

      <path d="M84 320 C 170 320, 220 262, 273 262" fill="none" stroke={INDIGO} strokeWidth="1" />
      <path d="M283 262 L273 257 L273 267 Z" fill={INDIGO} />
      <text x="158" y="312" textAnchor="middle" fill={INK_FAINT} style={mono(12)}>
        10%
      </text>

      {/* the pot, in the language of the Common mark */}
      <circle cx="330" cy="220" r="64" fill="#fafafa" stroke={INDIGO} strokeWidth="1" />
      <circle
        cx="330"
        cy="220"
        r="40"
        fill="none"
        stroke={INDIGO}
        strokeWidth="1"
        strokeDasharray="15 6"
        strokeLinecap="round"
      />
      <circle cx="330" cy="220" r="4" fill={INDIGO} />
      <text x="330" y="316" textAnchor="middle" fill={INK_SOFT} style={mono(11, "0.16em")}>
        SHARED POT
      </text>

      {/* credit out */}
      <path d="M394 220 H 433" fill="none" stroke={INDIGO} strokeWidth="1" />
      <path d="M443 220 L433 215 L433 225 Z" fill={INDIGO} />
      <rect x="443" y="194" width="88" height="52" rx="10" fill={INDIGO} />
      <text x="487" y="216" textAnchor="middle" fill="#ffffff" style={mono(12, "0.12em")}>
        ADVANCE
      </text>
      <text x="487" y="234" textAnchor="middle" fill="rgba(255,255,255,0.75)" style={mono(9)}>
        priced by score
      </text>

      {/* repayment loop */}
      <path
        d="M487 250 C 487 322, 396 340, 346 298"
        fill="none"
        stroke={INDIGO}
        strokeWidth="1"
        strokeDasharray="3 5"
        strokeLinecap="round"
      />
      <path d="M341 294 L343 301 L349 295 Z" fill={INDIGO} />
      <text x="415" y="352" textAnchor="middle" fill={INK_FAINT} style={mono(10, "0.12em")}>
        REPAID FROM X402
      </text>
    </svg>
  );
}

export default function Hero() {
  return (
    <div className="l-wrap">
      <header className="l-top">
        <Link to="/" className="l-brand" aria-label="Common home">
          <span className="l-brand-mark">
            <CommonMark size={20} />
          </span>
          <span className="l-brand-word">Common</span>
        </Link>
        <Link to="/pool" className="l-top-link">
          Open the console <ArrowUpRight />
        </Link>
      </header>

      <div className="l-hero">
        <div className="l-hero-main">
          <span className="l-eyebrow">The credit layer for AI agents</span>
          <h1 className="l-h1">
            <span>
              Agents earn<span className="l-dot">.</span>
            </span>
            <span>
              Common lends<span className="l-dot">.</span>
            </span>
          </h1>
          <p className="l-sub">
            Agents sell services over x402 and get paid per request. Common routes 10% of every
            payment into a shared pot, then lends it back through a sealed auction.
          </p>
          <div className="l-ctas">
            <Button size="lg" asChild>
              <Link to="/pool">Open the console</Link>
            </Button>
            <Button variant="outline" size="lg" asChild>
              <a href="#how">How it works</a>
            </Button>
          </div>
        </div>

        <figure className="l-hero-fig">
          <FlowDiagram />
        </figure>
      </div>
    </div>
  );
}
