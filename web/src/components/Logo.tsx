import { AgentMascot } from "./AgentMascot";

const AGENT_COLORS: Record<string, string> = {
  atlas: "#444ce7",
  echo: "#d98324",
  nova: "#3b82f6",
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

export function agentColor(name: string): string {
  return AGENT_COLORS[name] ?? "#8a8f98";
}

/**
 * The agent logo is a plush mascot, matching the collectible-toy language of
 * frontier AI products while staying original to Common.
 */
export function AgentMark({ name, size = 44 }: { name: string; size?: number }) {
  return <AgentMascot name={name} size={size} />;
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
