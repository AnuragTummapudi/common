import { test } from "node:test";
import assert from "node:assert/strict";
import { decideBid, decideBorrow, decideRepay } from "../src/lib/decision.js";

test("borrow skips below the score floor", () => {
  const d = decideBorrow("atlas", {
    score: 400,
    limit: 100n,
    feeBps: 1000,
    hasActiveAdvance: false,
    pot: 1000n,
  });
  assert.equal(d.action, "skip");
  assert.match(d.reasoning, /below/);
});

test("borrow skips when an advance is already open", () => {
  const d = decideBorrow("atlas", {
    score: 600,
    limit: 100n,
    feeBps: 900,
    hasActiveAdvance: true,
    pot: 1000n,
  });
  assert.equal(d.action, "skip");
  assert.match(d.reasoning, /already open/);
});

test("borrow approves a healthy member", () => {
  const d = decideBorrow("atlas", {
    score: 600,
    limit: 100n,
    feeBps: 900,
    hasActiveAdvance: false,
    pot: 1000n,
  });
  assert.equal(d.action, "borrow");
  assert.ok(d.confidence > 0.5);
});

test("repay requires full coverage", () => {
  assert.equal(decideRepay("atlas", 100n, 50n).action, "skip");
  assert.equal(decideRepay("atlas", 100n, 100n).action, "repay");
});

test("bid skips an empty pot", () => {
  const d = decideBid("atlas", 4800, 0n, 1.6);
  assert.equal(d.action, "skip");
});

test("bid approves a non-empty pot", () => {
  const d = decideBid("atlas", 4800, 1000n, 1.6);
  assert.equal(d.action, "bid");
});
