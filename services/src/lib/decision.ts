export interface Decision {
  action: "borrow" | "repay" | "bid" | "skip";
  agent: string;
  inputs: Record<string, string | number | boolean>;
  policy: Record<string, string | number | boolean>;
  reasoning: string;
  confidence: number;
}

export interface BorrowState {
  score: number;
  limit: bigint;
  feeBps: number;
  hasActiveAdvance: boolean;
  pot: bigint;
}

export function decideBorrow(agent: string, state: BorrowState): Decision {
  const policy = { minScore: 450, maxFeeBps: 1100, maxUtilizationBps: 5000 };
  const inputs = {
    score: state.score,
    limit: state.limit.toString(),
    feeBps: state.feeBps,
    hasActiveAdvance: state.hasActiveAdvance,
    pot: state.pot.toString(),
  };

  if (state.hasActiveAdvance) {
    return { action: "skip", agent, inputs, policy, confidence: 0.99, reasoning: "An advance is already open; repay it before borrowing again." };
  }
  if (state.score < policy.minScore) {
    return { action: "skip", agent, inputs, policy, confidence: 0.95, reasoning: `Score ${state.score} is below the ${policy.minScore} floor; borrowing would be mispriced.` };
  }
  if (state.feeBps > policy.maxFeeBps) {
    return { action: "skip", agent, inputs, policy, confidence: 0.9, reasoning: `Fee ${state.feeBps} bps exceeds the ${policy.maxFeeBps} bps ceiling; waiting for a better score.` };
  }
  if (state.limit === 0n) {
    return { action: "skip", agent, inputs, policy, confidence: 0.99, reasoning: "The pool has no capacity to advance against this history." };
  }

  return {
    action: "borrow",
    agent,
    inputs,
    policy,
    confidence: 0.8,
    reasoning: `Score ${state.score} clears the floor, fee ${state.feeBps} bps is under the ceiling, and the limit is ${state.limit} tinybar. Borrowing is accretive.`,
  };
}

export function decideRepay(agent: string, owed: bigint, available: bigint): Decision {
  const policy = { requireFullRepayment: true };
  const inputs = { owed: owed.toString(), available: available.toString() };
  if (available >= owed) {
    return { action: "repay", agent, inputs, policy, confidence: 0.97, reasoning: `Revenue covers the ${owed} tinybar owed; repaying closes the advance and raises the score.` };
  }
  return { action: "skip", agent, inputs, policy, confidence: 0.9, reasoning: `Revenue ${available} tinybar does not cover ${owed} tinybar owed; waiting for the next cycle.` };
}

export function decideBid(agent: string, discountBps: number, pot: bigint, roi: number): Decision {
  const policy = { maxDiscountBps: 5000, shade: 0.8 };
  const inputs = { discountBps, pot: pot.toString(), roi };
  if (pot === 0n) {
    return { action: "skip", agent, inputs, policy, confidence: 0.99, reasoning: "The pot is empty; there is nothing to bid for." };
  }
  return {
    action: "bid",
    agent,
    inputs,
    policy,
    confidence: 0.75,
    reasoning: `Expected ROI ${roi}× supports a ${discountBps} bps discount after ${policy.shade} shading; bidding is positive expected value.`,
  };
}
