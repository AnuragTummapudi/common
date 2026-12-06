import { isConfigured, mirrorUrl, topicId } from "./chain";

const DEMO_AUDIT_BASE = Math.floor(Date.now() / 1000);

export interface AuditEntry {
  type: string;
  agent?: string;
  amount?: string;
  discountBps?: number;
  memo?: string;
  action?: string;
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
  if (!res.ok) return [];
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
    { type: "decision", agent: "atlas", action: "borrow", reasoning: "Score 610 clears the floor, fee 8.95% is under the ceiling, limit is positive. Borrowing is accretive.", consensusTimestamp: `${base - 15}.000000000` },
    { type: "revenue", agent: "score", amount: "100000", memo: "score:atlas", consensusTimestamp: `${base - 20}.000000000` },
    { type: "cost", agent: "score", amount: "100000", memo: "price feed", consensusTimestamp: `${base - 25}.000000000` },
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
