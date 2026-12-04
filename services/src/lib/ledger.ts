import { submitAudit } from "./hcs.js";

export interface LedgerEntry {
  kind: "revenue" | "cost";
  agent: string;
  amountTinybar: bigint;
  memo: string;
  tx?: string;
}

export async function recordLedger(
  accountId: string,
  privateKey: string,
  entry: LedgerEntry,
): Promise<void> {
  await submitAudit(accountId, privateKey, {
    type: entry.kind,
    agent: entry.agent,
    amount: entry.amountTinybar.toString(),
    memo: entry.memo,
    tx: entry.tx,
  });
}
