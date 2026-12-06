import { useEffect, useRef } from "react";

const TELEMETRY_TOKENS = [
  "SETTLEMENT_STATUS: COMPLETE",
  "POT_BALANCE: 0.0842 HBAR",
  "CONTRIBUTION_SHARE: 10.0%",
  "TXN_ID: 0x8F29A01C",
  "BLOCK_HASH: 0xA91F82C7",
  "AGENT_ID: atlas.common.eth",
  "AGENT_ID: echo.common.eth",
  "AGENT_ID: nova.common.eth",
  "CREDIT_SCORE: 610 / 850",
  "CREDIT_SCORE: 690 / 850",
  "ADVANCE_FEE: 8.95%",
  "NETWORK: HEDERA_TESTNET_296",
  "HCS_AUDIT: VERIFIED",
  "HIP_1215: SCHEDULED",
  "X402_PAYMENT: 200 OK",
  "ROUND_STATE: COMMIT_REVEAL",
  "COMMITTEE: SEPOLIA_ALLOWLIST",
  "PROCESSING_TIME: 0.024s",
  "STAKE_LOCK: 0.0100 HBAR",
  "SEALED_BID: 4800 BPS",
];

const SCRAMBLE_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_:";

interface Cell {
  text: string;
  x: number;
  y: number;
  baseAlpha: number;
  phase: number;
}

interface MatrixBackdropProps {
  className?: string;
  density?: "normal" | "dense";
}

/**
 * Ambient monospace ledger telemetry canvas with cursor-reactive radial scramble spotlight,
 * matching the etched background data matrix in the reference design.
 */
export default function MatrixBackdrop({
  className = "",
  density = "normal",
}: MatrixBackdropProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerRef = useRef<{ x: number; y: number; active: boolean }>({
    x: -9999,
    y: -9999,
    active: false,
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let width = 0;
    let height = 0;
    let dpr = 1;
    let cells: Cell[] = [];
    let rafId = 0;
    let frameCount = 0;

    const buildGrid = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);

      const colStep = density === "dense" ? 210 : 236;
      const rowStep = density === "dense" ? 20 : 22;
      const cols = Math.ceil(width / colStep) + 1;
      const rows = Math.ceil(height / rowStep) + 1;
      cells = [];

      let idx = 0;
      for (let r = 0; r < rows; r++) {
        const xOffset = (r % 2) * 44;
        for (let c = 0; c < cols; c++) {
          const token = TELEMETRY_TOKENS[(idx + r * 3 + c * 7) % TELEMETRY_TOKENS.length];
          idx++;
          cells.push({
            text: token,
            x: c * colStep - xOffset + 12,
            y: r * rowStep + 14,
            baseAlpha: 0.025 + ((r * 13 + c * 7) % 10) * 0.0032,
            phase: (r * 0.7 + c * 1.1) % (Math.PI * 2),
          });
        }
      }
    };

    const scrambleString = (src: string, seed: number) => {
      let out = "";
      for (let i = 0; i < src.length; i++) {
        const ch = src[i];
        if (ch === " " || ch === ":" || ch === "." || ch === "/") {
          out += ch;
        } else if ((i + seed) % 3 === 0) {
          out += SCRAMBLE_CHARS[(seed + i * 7) % SCRAMBLE_CHARS.length];
        } else {
          out += ch;
        }
      }
      return out;
    };

    const draw = () => {
      frameCount++;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.font = '400 10px "Geist Mono", ui-monospace, monospace';
      ctx.textBaseline = "middle";

      const ptr = pointerRef.current;
      const spotRadius = 155;
      const scrambleTick = Math.floor(frameCount / 4);

      for (let i = 0; i < cells.length; i++) {
        const cell = cells[i];
        // Soft vertical & horizontal fade near container edges
        const edgeX = Math.min(cell.x / 90, (width - cell.x) / 90, 1);
        const edgeY = Math.min(cell.y / 70, (height - cell.y) / 70, 1);
        const edgeMask = Math.max(0.15, Math.min(1, Math.min(edgeX, edgeY)));

        let alpha = cell.baseAlpha * edgeMask;
        let label = cell.text;

        if (ptr.active) {
          const dx = cell.x + 80 - ptr.x;
          const dy = cell.y - ptr.y;
          const dist = Math.hypot(dx, dy);
          if (dist < spotRadius) {
            const strength = Math.pow(1 - dist / spotRadius, 1.45);
            alpha = Math.min(0.42, alpha + strength * 0.36);
            if (!reducedMotion && strength > 0.28) {
              label = scrambleString(cell.text, scrambleTick + i);
            }
          }
        } else if (!reducedMotion && (frameCount + i * 19) % 420 < 4) {
          alpha = Math.min(0.16, alpha + 0.04);
        }

        ctx.fillStyle = `rgba(19, 19, 19, ${alpha.toFixed(3)})`;
        ctx.fillText(label, cell.x, cell.y);
      }

      if (!reducedMotion) {
        rafId = requestAnimationFrame(draw);
      }
    };

    buildGrid();
    draw();

    const onResize = () => {
      buildGrid();
      if (reducedMotion) draw();
    };

    const onMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const inside = x >= -80 && x <= rect.width + 80 && y >= -80 && y <= rect.height + 80;
      pointerRef.current = { x, y, active: inside };
      if (reducedMotion) draw();
    };

    window.addEventListener("resize", onResize);
    window.addEventListener("pointermove", onMove, { passive: true });

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("pointermove", onMove);
    };
  }, [density]);

  return <canvas ref={canvasRef} className={`cl-matrix-canvas ${className}`} aria-hidden="true" />;
}
