import { useId } from "react";

/**
 * Original vector plush mascots for the three agents.
 *
 * The reference language is a 3D collectible plush: soft body, fuzzy fabric,
 * big glossy googly eyes, one accessory, a stitched seam, and studio light.
 * These are hand-built SVGs so they stay crisp at every size and remain ours.
 */

const BODY: Record<string, string> = {
  atlas:
    "M60 16 C68 16 76 20 82 28 C90 34 94 44 92 54 C90 66 82 78 70 86 C66 89 54 89 50 86 C38 78 30 66 28 54 C26 44 30 34 38 28 C44 20 52 16 60 16 Z",
  echo:
    "M60 16 C66 10 78 12 84 20 C94 22 100 34 96 46 C100 56 96 70 86 76 C82 86 70 90 60 84 C50 90 38 86 34 76 C24 70 20 56 24 46 C20 34 26 22 36 20 C42 12 54 10 60 16 Z",
  nova:
    "M60 14 C67 14 73 19 76 26 C85 27 92 34 92 43 C92 52 85 59 76 60 C73 67 67 72 60 72 C53 72 47 67 44 60 C35 59 28 52 28 43 C28 34 35 27 44 26 C47 19 53 14 60 14 Z",
};

const PALETTE: Record<
  string,
  { light: string; base: string; dark: string; seam: string; shade: string }
> = {
  atlas: {
    light: "#d6d9ff",
    base: "#9aa0f7",
    dark: "#5b5fd6",
    seam: "#444ce7",
    shade: "rgba(30,20,90,0.35)",
  },
  echo: {
    light: "#ffe7c2",
    base: "#f5b45a",
    dark: "#c47a1e",
    seam: "#8a5a1a",
    shade: "rgba(90,50,0,0.35)",
  },
  nova: {
    light: "#cdeeff",
    base: "#7cc7ff",
    dark: "#3f86b8",
    seam: "#1f3a5c",
    shade: "rgba(0,40,80,0.35)",
  },
};

function Eyes({
  eyeId,
  cx1,
  cx2,
  cy,
  rx,
  ry,
}: {
  eyeId: string;
  cx1: number;
  cx2: number;
  cy: number;
  rx: number;
  ry: number;
}) {
  const pupil = rx * 0.58;
  return (
    <g>
      <ellipse cx={cx1} cy={cy} rx={rx} ry={ry} fill={`url(#${eyeId})`} />
      <ellipse cx={cx2} cy={cy} rx={rx} ry={ry} fill={`url(#${eyeId})`} />
      <circle cx={cx1 + 1} cy={cy + 1} r={pupil} fill="#15171a" />
      <circle cx={cx2 - 1} cy={cy + 1} r={pupil} fill="#15171a" />
      <circle cx={cx1 - 3} cy={cy - 4} r={rx * 0.22} fill="#ffffff" />
      <circle cx={cx2 - 3} cy={cy - 4} r={rx * 0.22} fill="#ffffff" />
      <circle cx={cx1 + 3} cy={cy + 5} r={rx * 0.1} fill="rgba(255,255,255,0.7)" />
      <circle cx={cx2 + 3} cy={cy + 5} r={rx * 0.1} fill="rgba(255,255,255,0.7)" />
    </g>
  );
}

function AtlasGlasses() {
  return (
    <g fill="none" stroke="#1b1d20" strokeWidth="3.2" strokeLinecap="round">
      <rect x="27" y="41" width="28" height="23" rx="10" />
      <rect x="65" y="41" width="28" height="23" rx="10" />
      <path d="M55 51 Q60 48 65 51" />
      <path d="M27 49 L21 47" />
      <path d="M93 49 L99 47" />
    </g>
  );
}

function EchoHeadphones() {
  return (
    <g>
      <path
        d="M26 46 C26 22 94 22 94 46"
        fill="none"
        stroke="#2a2e35"
        strokeWidth="7"
        strokeLinecap="round"
      />
      <rect x="17" y="40" width="16" height="27" rx="7" fill="#2a2e35" />
      <rect x="87" y="40" width="16" height="27" rx="7" fill="#2a2e35" />
      <rect x="20" y="45" width="10" height="17" rx="4" fill="#ff9f45" opacity="0.85" />
      <rect x="90" y="45" width="10" height="17" rx="4" fill="#ff9f45" opacity="0.85" />
      <path d="M60 20 L60 8" stroke="#2a2e35" strokeWidth="3" strokeLinecap="round" />
      <circle cx="60" cy="6" r="3.2" fill="#ffb86b" stroke="#2a2e35" strokeWidth="2" />
    </g>
  );
}

function NovaBowTie() {
  return (
    <g>
      <path d="M42 56 L58 64 L42 72 Z" fill="#e0a83c" />
      <path d="M78 56 L62 64 L78 72 Z" fill="#e0a83c" />
      <rect x="55" y="59" width="10" height="10" rx="3" fill="#c98f2a" />
      <path d="M60 14 L60 6" stroke="#1f3a5c" strokeWidth="2.5" strokeLinecap="round" />
      <path
        d="M60 0.5 L61.9 4.6 L66 5.5 L61.9 6.4 L60 10.5 L58.1 6.4 L54 5.5 L58.1 4.6 Z"
        fill="#e0a83c"
      />
    </g>
  );
}

export function AgentMascot({ name, size = 48 }: { name: string; size?: number }) {
  const uid = useId().replace(/:/g, "");
  const p = PALETTE[name] ?? PALETTE.atlas;
  const body = BODY[name] ?? BODY.atlas;

  const bodyId = `${uid}-body`;
  const shadeId = `${uid}-shade`;
  const eyeId = `${uid}-eye`;
  const texId = `${uid}-tex`;
  const clipId = `${uid}-clip`;
  const blurId = `${uid}-blur`;

  const eyeCx1 = name === "atlas" ? 41 : name === "nova" ? 44 : 43;
  const eyeCx2 = name === "atlas" ? 79 : name === "nova" ? 76 : 77;
  const eyeCy = name === "nova" ? 42 : 52;
  const eyeRx = name === "atlas" ? 12 : name === "nova" ? 11 : 13;
  const eyeRy = name === "atlas" ? 14 : name === "nova" ? 13 : 15;
  const seam = name === "nova" ? "M60 18 L60 70" : name === "echo" ? "M60 20 L60 82" : "M60 20 L60 88";
  const shadowCy = name === "nova" ? 82 : name === "echo" ? 94 : 98;
  const shadowRx = name === "nova" ? 26 : name === "echo" ? 30 : 28;

  return (
    <svg
      viewBox="0 0 120 120"
      width={size}
      height={size}
      className="agent-mascot"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={bodyId} cx="36%" cy="26%" r="82%">
          <stop offset="0%" stopColor={p.light} />
          <stop offset="48%" stopColor={p.base} />
          <stop offset="100%" stopColor={p.dark} />
        </radialGradient>
        <radialGradient id={shadeId} cx="50%" cy="50%" r="62%">
          <stop offset="52%" stopColor="rgba(0,0,0,0)" />
          <stop offset="100%" stopColor={p.shade} />
        </radialGradient>
        <radialGradient id={eyeId} cx="38%" cy="32%" r="72%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="68%" stopColor="#f4f4ef" />
          <stop offset="100%" stopColor="#c9ccc2" />
        </radialGradient>
        <pattern id={texId} width="7" height="7" patternUnits="userSpaceOnUse">
          <circle cx="1.2" cy="1.2" r="0.7" fill="rgba(255,255,255,0.16)" />
          <circle cx="4.6" cy="4.6" r="0.6" fill="rgba(0,0,0,0.10)" />
        </pattern>
        <clipPath id={clipId}>
          <path d={body} />
        </clipPath>
        <filter id={blurId} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="4" />
        </filter>
      </defs>

      <ellipse
        cx="60"
        cy={shadowCy}
        rx={shadowRx}
        ry="5"
        fill="rgba(0,0,0,0.4)"
        filter={`url(#${blurId})`}
      />

      <path d={body} fill={`url(#${bodyId})`} />
      <path d={body} fill="none" stroke="rgba(0,0,0,0.22)" strokeWidth="1.5" />
      <g clipPath={`url(#${clipId})`}>
        <rect x="0" y="0" width="120" height="120" fill={`url(#${texId})`} />
        <path d={body} fill={`url(#${shadeId})`} />
        <ellipse
          cx="42"
          cy="30"
          rx="20"
          ry="11"
          fill="rgba(255,255,255,0.28)"
          filter={`url(#${blurId})`}
          transform="rotate(-18 42 30)"
        />
        {name === "atlas" && (
          <>
            <path
              d="M60 22 C50 34 50 46 60 58 C70 46 70 34 60 22"
              fill="none"
              stroke="rgba(50,80,10,0.32)"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <path
              d="M34 46 C44 50 52 58 56 70"
              fill="none"
              stroke="rgba(50,80,10,0.28)"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <path
              d="M86 46 C76 50 68 58 64 70"
              fill="none"
              stroke="rgba(50,80,10,0.28)"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
          </>
        )}
      </g>

      <path
        d={seam}
        stroke={p.seam}
        strokeWidth="3.5"
        strokeDasharray="4 4"
        strokeLinecap="round"
        opacity="0.95"
      />

      <Eyes eyeId={eyeId} cx1={eyeCx1} cx2={eyeCx2} cy={eyeCy} rx={eyeRx} ry={eyeRy} />

      {name === "atlas" && <AtlasGlasses />}
      {name === "echo" && <EchoHeadphones />}
      {name === "nova" && <NovaBowTie />}
    </svg>
  );
}
