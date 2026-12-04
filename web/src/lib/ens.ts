import { ensParent, sepoliaClient } from "./chain";

export interface EnsProfile {
  name: string;
  context?: string;
  endpoint?: string;
  score?: string;
  contributed?: string;
  received?: string;
  model?: string;
}

const KEYS = [
  "agent-context",
  "agent-endpoint[web]",
  "common.score",
  "common.contributed",
  "common.received",
  "common.model",
] as const;

export async function loadEns(agent: string): Promise<EnsProfile> {
  const name = `${agent}.${ensParent}`;
  const values = await Promise.all(
    KEYS.map(async (key) => {
      try {
        return await sepoliaClient.getEnsText({ name, key });
      } catch {
        return null;
      }
    }),
  );
  return {
    name,
    context: values[0] ?? undefined,
    endpoint: values[1] ?? undefined,
    score: values[2] ?? undefined,
    contributed: values[3] ?? undefined,
    received: values[4] ?? undefined,
    model: values[5] ?? undefined,
  };
}
