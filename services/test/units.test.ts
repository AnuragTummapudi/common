import { test } from "node:test";
import assert from "node:assert/strict";
import {
  TINYBARS_PER_HBAR,
  WEIBARS_PER_HBAR,
  WEIBARS_PER_TINYBAR,
  calculateBps,
  calculateCumulativeContribution,
  formatTinybarsToHbar,
  isSubTinybarWeibars,
  parseHbarToTinybars,
  serializeBigInts,
  tinybarsToWeibars,
  weibarsToTinybars,
} from "../src/lib/units.js";

test("parses 1 HBAR and 1 tinybar accurately", () => {
  assert.equal(parseHbarToTinybars("1"), TINYBARS_PER_HBAR);
  assert.equal(parseHbarToTinybars("0.00000001"), 1n);
  assert.equal(parseHbarToTinybars("0.0003"), 30_000n);
  assert.equal(parseHbarToTinybars("12.34567890"), 1_234_567_890n);
});

test("rejects invalid decimals and sub-tinybar precision", () => {
  assert.throws(() => parseHbarToTinybars("0.123456789"), /Sub-tinybar/);
  assert.throws(() => parseHbarToTinybars("-1"), /Invalid HBAR/);
  assert.throws(() => parseHbarToTinybars("1e5"), /Invalid HBAR/);
  assert.throws(() => parseHbarToTinybars(""), /Invalid HBAR/);
});

test("converts tinybars to weibars and back safely", () => {
  assert.equal(tinybarsToWeibars(TINYBARS_PER_HBAR), WEIBARS_PER_HBAR);
  assert.equal(tinybarsToWeibars(30_000n), 300_000_000_000_000n);
  assert.equal(weibarsToTinybars(300_000_000_000_000n), 30_000n);
  assert.equal(isSubTinybarWeibars(5_000_000_000n), true);
  assert.equal(isSubTinybarWeibars(WEIBARS_PER_TINYBAR), false);

  assert.throws(() => weibarsToTinybars(15_000_000_000n, "exact"), /sub-tinybar/);
  assert.equal(weibarsToTinybars(15_000_000_000n, "floor"), 1n);
});

test("handles large bigint amounts and formatting without precision loss", () => {
  const huge = 50_000_000_000n * TINYBARS_PER_HBAR;
  assert.equal(formatTinybarsToHbar(huge, 2), "50000000000.00");
  assert.equal(formatTinybarsToHbar(-30_000n, 4), "-0.0003");
  assert.equal(tinybarsToWeibars(huge), 50_000_000_000n * WEIBARS_PER_HBAR);
  assert.deepEqual(serializeBigInts({ amount: huge, nested: [1n] }), {
    amount: huge.toString(),
    nested: ["1"],
  });
});

test("computes basis-point shares and cumulative contributions without drift", () => {
  assert.equal(calculateBps(300_000n, 1000), 30_000n);

  // Example from spec: 300,000 tinybars revenue, 20,000 already confirmed => 10,000 remaining
  const c1 = calculateCumulativeContribution(300_000n, 1000, 20_000n);
  assert.equal(c1.totalRequiredTinybars, 30_000n);
  assert.equal(c1.remainingTinybars, 10_000n);

  // Fractional tinybar rounding: 5 tinybars @ 10% => 0, then +5 more (10 total) => 1 tinybar due
  const f1 = calculateCumulativeContribution(5n, 1000, 0n);
  assert.equal(f1.remainingTinybars, 0n);
  const f2 = calculateCumulativeContribution(10n, 1000, 0n);
  assert.equal(f2.remainingTinybars, 1n);
});

test("distinguishes Solidity ABI tinybar arguments from JSON-RPC weibar tx values", () => {
  const advanceTinybars = parseHbarToTinybars("0.0003"); // 30,000 tinybars
  const rpcValueWeibars = tinybarsToWeibars(advanceTinybars); // 300,000,000,000,000 weibars
  assert.equal(advanceTinybars, 30_000n);
  assert.equal(rpcValueWeibars, 300_000_000_000_000n);
  assert.notEqual(advanceTinybars, rpcValueWeibars);
});
