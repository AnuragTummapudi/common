import { isConfigured, mirrorUrl, topicId } from "./chain";

const DEMO_AUDIT_BASE = Math.floor(Date.now() / 1000);

export interface AuditEntry {
  type: string;
  classification?: string;
  agent?: string;
  strategy?: string;
  amount?: string;
  discountBps?: number;
  memo?: string;
  action?: string;
  proposedAction?: string;
  finalAction?: string;
  decisionId?: string;
  decisionSource?: "ai_model" | "deterministic_fallback" | "human_manual";
  policyApproved?: boolean;
  rejectionReason?: string;
  reasoning?: string;
  tx?: string;
  ts?: number;
  consensusTimestamp?: string;
}

export async function loadAudit(limit = 25): Promise<AuditEntry[]> {
  if (!isConfigured) return demoAudit();
  if (!topicId) return [];
  const url = `${mirrorUrl}/api/v1/topics/${topicId}/messages?limit=${limit}&order=desc`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Mirror Node HCS fetch failed: HTTP ${res.status}`);
  }
  const json = (await res.json()) as { messages?: Array<{ message: string; consensus_timestamp: string }> };
  return (json.messages ?? []).map((m) => {
    try {
      const decoded = JSON.parse(atob(m.message)) as AuditEntry;
      return { ...decoded, consensusTimestamp: m.consensus_timestamp };
    } catch {
      return { type: "unknown", consensusTimestamp: m.consensus_timestamp };
    }
  });
}

function demoAudit(): AuditEntry[] {
  const base = DEMO_AUDIT_BASE;
  return [
    {
      type: "decision",
      agent: "echo",
      strategy: "growth",
      decisionId: "demo-echo-borrow-1",
      decisionSource: "deterministic_fallback",
      proposedAction: "BORROW",
      finalAction: "BORROW",
      action: "BORROW",
      policyApproved: true,
      amount: "150000",
      reasoning: "Shortfall borrow of 150000 tinybars funds input cost for +200000 net EV opportunity.",
      consensusTimestamp: `${base - 10}.000000000`,
    },
    {
      type: "decision",
      agent: "atlas",
      strategy: "conservative",
      decisionId: "demo-atlas-reject-1",
      decisionSource: "deterministic_fallback",
      proposedAction: "BORROW",
      finalAction: "REJECT_OPPORTUNITY",
      action: "REJECT_OPPORTUNITY",
      policyApproved: false,
      rejectionReason: "Speculative demand cannot justify committed borrowing.",
      amount: "0",
      reasoning: "Deterministic guardrail rejected speculative unfunded demand.",
      consensusTimestamp: `${base - 12}.000000000`,
    },
    { type: "revenue", classification: "external_unverified", agent: "score", amount: "100000", memo: "score:atlas (unverified external)", consensusTimestamp: `${base - 20}.000000000` },
    { type: "cost", classification: "operating_expense", agent: "score", amount: "50000", memo: "nova pool risk feed", consensusTimestamp: `${base - 25}.000000000` },
    { type: "payout", agent: "nova", amount: "4380000", consensusTimestamp: `${base - 40}.000000000` },
    { type: "bid", agent: "nova", discountBps: 5000, consensusTimestamp: `${base - 55}.000000000` },
    { type: "bid", agent: "atlas", discountBps: 4800, consensusTimestamp: `${base - 56}.000000000` },
    { type: "bid", agent: "echo", discountBps: 2400, consensusTimestamp: `${base - 57}.000000000` },
    { type: "contribution", agent: "atlas", amount: "310000", consensusTimestamp: `${base - 70}.000000000` },
    { type: "contribution", agent: "echo", amount: "274000", consensusTimestamp: `${base - 71}.000000000` },
    { type: "contribution", agent: "nova", amount: "258000", consensusTimestamp: `${base - 72}.000000000` },
  ];
}

export function formatConsensusTime(ts?: string): string {
  if (!ts) return "—";
  const seconds = Number(ts.split(".")[0]);
  if (!Number.isFinite(seconds)) return ts;
  return new Intl.DateTimeFormat(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(new Date(seconds * 1000));
}
