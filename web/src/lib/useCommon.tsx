import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { loadCredit, loadMembers, loadPool, type CreditView, type MemberView, type PoolView } from "./chain";
import { loadAudit, type AuditEntry } from "./hcs";
import { loadEns, type EnsProfile } from "./ens";

export const AGENT_NAMES = ["atlas", "echo", "nova"] as const;
export type AgentName = (typeof AGENT_NAMES)[number];

interface CommonState {
  pool: PoolView | null;
  members: MemberView[];
  credits: Record<string, CreditView>;
  audit: AuditEntry[];
  ens: Record<string, EnsProfile>;
  error: string | null;
  loading: boolean;
}

const CommonContext = createContext<CommonState>({
  pool: null,
  members: [],
  credits: {},
  audit: [],
  ens: {},
  error: null,
  loading: true,
});

export function CommonProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<CommonState>({
    pool: null,
    members: [],
    credits: {},
    audit: [],
    ens: {},
    error: null,
    loading: true,
  });

  useEffect(() => {
    let alive = true;
    async function tick() {
      try {
        const [pool, members, audit] = await Promise.all([loadPool(), loadMembers(), loadAudit()]);
        const [profiles, creditPairs] = await Promise.all([
          Promise.all(AGENT_NAMES.map((n) => loadEns(n))),
          Promise.all(members.map(async (m) => [m.wallet, await loadCredit(m.wallet)] as const)),
        ]);
        if (!alive) return;
        setState({
          pool,
          members,
          credits: Object.fromEntries(creditPairs),
          audit,
          ens: Object.fromEntries(profiles.map((p) => [p.name.split(".")[0], p])),
          error: null,
          loading: false,
        });
      } catch (err) {
        if (!alive) return;
        setState((s) => ({ ...s, error: err instanceof Error ? err.message : String(err), loading: false }));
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
