const AGENT_COLORS: Record<string, string> = {
  atlas: "#c8ff5e",
  echo: "#ffb86b",
  nova: "#7cc7ff",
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

export function AgentMark({ name, size = 18 }: { name: string; size?: number }) {
  const color = AGENT_COLORS[name] ?? "#8a8f98";
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 18 18",
    fill: "none",
    "aria-hidden": true as const,
    className: "agent-mark",
  };

  if (name === "atlas") {
    return (
      <svg {...common}>
        <path d="M9 2 L16 15.5 H2 Z" fill={color} />
      </svg>
    );
  }
  if (name === "echo") {
    return (
      <svg {...common}>
        <circle cx="9" cy="9" r="6.5" stroke={color} strokeWidth="2.5" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <path d="M9 1.5 L15.5 5.25 V12.75 L9 16.5 L2.5 12.75 V5.25 Z" stroke={color} strokeWidth="2" />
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
