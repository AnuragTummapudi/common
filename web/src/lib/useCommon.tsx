import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { isConfigured, loadCredit, loadMembers, loadPool, scoreApiUrl, type CreditView, type MemberView, type PoolView } from "./chain";
import { loadAudit, type AuditEntry } from "./hcs";
import { loadEns, type EnsProfile } from "./ens";

export const AGENT_NAMES = ["atlas", "echo", "nova"] as const;
export type AgentName = (typeof AGENT_NAMES)[number];

export interface DecisionView {
  decisionId: string;
  agent: string;
  strategy: string;
  decisionSource: "ai_model" | "deterministic_fallback" | "human_manual";
  provider?: string;
  model?: string;
  opportunityId?: string;
  proposedAction: string;
  finalAction: string;
  amountTinybars: string;
  policyApproved: boolean;
  rejectionReasons: string[];
  justification: string;
  expectedBenefitTinybars: string;
  riskClassification: string;
  executionStatus: "proposed" | "rejected" | "executed" | "failed" | "held";
  txHash?: string;
  timestamp: number;
}

export interface TreasuryApiSummary {
  verifiedExternalRevenueTinybars: string;
  unverifiedExternalRevenueTinybars: string;
  internalRevenueTinybars: string;
  operatingExpensesTinybars: string;
  financingFeesTinybars: string;
  netOperatingProfitTinybars: string;
  verifiedNetOperatingProfitTinybars: string;
}

interface CommonState {
  isLive: boolean;
  pool: PoolView | null;
  members: MemberView[];
  credits: Record<string, CreditView>;
  audit: AuditEntry[];
  ens: Record<string, EnsProfile>;
  decisions: DecisionView[];
  treasurySummary: TreasuryApiSummary | null;
  error: string | null;
  loading: boolean;
}

const CommonContext = createContext<CommonState>({
  isLive: false,
  pool: null,
  members: [],
  credits: {},
  audit: [],
  ens: {},
  decisions: [],
  treasurySummary: null,
  error: null,
  loading: true,
});

async function fetchBureauTelemetry(): Promise<{
  decisions: DecisionView[];
  treasurySummary: TreasuryApiSummary | null;
}> {
  if (!scoreApiUrl) return { decisions: [], treasurySummary: null };
  const [dRes, tRes] = await Promise.all([
    fetch(`${scoreApiUrl}/decisions`),
    fetch(`${scoreApiUrl}/treasury`),
  ]);
  if (!dRes.ok || !tRes.ok) {
    throw new Error(`Score API telemetry error: decisions=${dRes.status} treasury=${tRes.status}`);
  }
  const decisions = ((await dRes.json()) as { decisions?: DecisionView[] }).decisions ?? [];
  const treasurySummary = ((await tRes.json()) as { ledgerSummary?: TreasuryApiSummary }).ledgerSummary ?? null;
  return { decisions, treasurySummary };
}

export function CommonProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<CommonState>({
    isLive: isConfigured,
    pool: null,
    members: [],
    credits: {},
    audit: [],
    ens: {},
    decisions: [],
    treasurySummary: null,
    error: null,
    loading: true,
  });

  useEffect(() => {
    let alive = true;
    async function tick() {
      try {
        const [pool, members, audit, telemetry] = await Promise.all([
          loadPool(),
          loadMembers(),
          loadAudit(),
          fetchBureauTelemetry(),
        ]);
        const [profiles, creditPairs] = await Promise.all([
          Promise.all([...AGENT_NAMES, "score"].map((n) => loadEns(n))),
          Promise.all(members.map(async (m) => [m.wallet, await loadCredit(m.wallet)] as const)),
        ]);
        if (!alive) return;
        setState({
          isLive: isConfigured,
          pool,
          members,
          credits: Object.fromEntries(creditPairs),
          audit,
          ens: Object.fromEntries(profiles.map((p) => [p.name.split(".")[0], p])),
          decisions: telemetry.decisions,
          treasurySummary: telemetry.treasurySummary,
          error: null,
          loading: false,
        });
      } catch (err) {
        if (!alive) return;
        setState((s) => ({
          ...s,
          isLive: false,
          error: err instanceof Error ? err.message : String(err),
          loading: false,
        }));
      }
    }
    tick();
    const id = setInterval(tick, 5000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  return <CommonContext.Provider value={state}>{children}</CommonContext.Provider>;
}

export function useCommon() {
  return useContext(CommonContext);
}

export function agentNameFor(members: MemberView[], wallet: string): string {
  const idx = members.findIndex((m) => m.wallet.toLowerCase() === wallet.toLowerCase());
  return idx >= 0 ? AGENT_NAMES[idx] ?? wallet : wallet;
}
