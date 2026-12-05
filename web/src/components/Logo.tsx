const AGENT_COLORS: Record<string, string> = {
  atlas: "#c8ff5e",
  echo: "#ffb86b",
  nova: "#7cc7ff",
};

export const AGENT_ROLES: Record<string, string> = {
  atlas: "reasoning",
  echo: "retrieval",
  nova: "synthesis",
};

export function CommonMark({ size = 22 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className="common-mark"
    >
      <circle
        cx="16"
        cy="16"
        r="12"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeDasharray="18 7"
        strokeLinecap="round"
      />
      <circle cx="16" cy="16" r="3" fill="currentColor" />
    </svg>
  );
}

/**
 * Agent marks are original glyphs in the visual language of frontier-model
 * logos: a node graph, an orbit, and a generative spark. They are not copies
 * of any provider's trademark.
 */
export function AgentMark({ name, size = 18 }: { name: string; size?: number }) {
  const color = AGENT_COLORS[name] ?? "#8a8f98";
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 18 18",
    fill: "none",
    "aria-hidden": true as const,
    className: `agent-mark agent-mark-${name}`,
  };

  if (name === "atlas") {
    // A hidden layer: five nodes, four edges.
    return (
      <svg {...common}>
        <g stroke={color} strokeWidth="1.1" strokeLinecap="round" opacity="0.5">
          <path d="M9 9 3.6 3.6M9 9l5.4-5.4M9 9l-5.4 5.4M9 9l5.4 5.4" />
        </g>
        <circle cx="9" cy="9" r="2.1" fill={color} />
        <circle cx="3.6" cy="3.6" r="1.35" fill={color} />
        <circle cx="14.4" cy="3.6" r="1.35" fill={color} />
        <circle cx="3.6" cy="14.4" r="1.35" fill={color} />
        <circle cx="14.4" cy="14.4" r="1.35" fill={color} />
      </svg>
    );
  }

  if (name === "echo") {
    // An orbit: a core with a satellite on the ring.
    return (
      <svg {...common}>
        <ellipse
          cx="9"
          cy="9"
          rx="7"
          ry="3.1"
          transform="rotate(-32 9 9)"
          stroke={color}
          strokeWidth="1.5"
        />
        <circle cx="9" cy="9" r="1.9" fill={color} />
        <circle cx="14.9" cy="5.3" r="1.3" fill={color} />
      </svg>
    );
  }

  // A generative spark: four concave points.
  return (
    <svg {...common}>
      <path
        d="M9 1.1c.7 4.5 3.4 7.2 7.9 7.9-4.5.7-7.2 3.4-7.9 7.9-.7-4.5-3.4-7.2-7.9-7.9 4.5-.7 7.2-3.4 7.9-7.9Z"
        fill={color}
      />
    </svg>
  );
}

const SPONSORS = ["Hedera", "ENS", "Bloxchain"];

export function SponsorStrip() {
  return (
    <div className="sponsors">
      <span className="label">built with</span>
      {SPONSORS.map((s) => (
        <span key={s} className="sponsor">
          {s}
        </span>
      ))}
    </div>
  );
}
