import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { decideLimit, type LimitConfig } from "./rate-limit";

const config: LimitConfig = {
  conversational: 60,
  conversationalSeconds: 60,
  burst: 15,
  burstSeconds: 10,
  cooldownSeconds: 30,
};

describe("citizen rate limit", () => {
  it("allows a normal complaint-sized sequence and blocks only the burst overflow", () => {
    const now = 1_000_000;
    let state = { burstCount: 0, conversationalCount: 0, cooldownUntil: null as number | null, strikes: 0, warned: false };
    for (let index = 1; index <= 15; index += 1) {
      state = { ...state, burstCount: index, conversationalCount: index };
      const result = decideLimit(state, config, now);
      assert.equal(result.decision.allow, true);
    }
    state = { ...state, burstCount: 16, conversationalCount: 16 };
    const blocked = decideLimit(state, config, now);
    assert.equal(blocked.decision.allow, false);
    assert.equal(blocked.decision.warn, true);
    assert.equal(blocked.decision.retrySeconds, 30);
    const repeat = decideLimit(
      { burstCount: 0, conversationalCount: 0, cooldownUntil: blocked.cooldownUntil, strikes: blocked.strikes, warned: true },
      config,
      now + 1000,
    );
    assert.equal(repeat.decision.allow, false);
    assert.equal(repeat.decision.warn, false);
  });

  it("allows sixty spaced messages and warns once on the next one", () => {
    const now = 1_000_000;
    const allowed = decideLimit(
      { burstCount: 1, conversationalCount: 60, cooldownUntil: null, strikes: 0, warned: false },
      config,
      now,
    );
    assert.equal(allowed.decision.allow, true);
    const over = decideLimit(
      { burstCount: 1, conversationalCount: 61, cooldownUntil: null, strikes: 0, warned: false },
      config,
      now,
    );
    assert.equal(over.decision.allow, false);
    assert.equal(over.decision.warn, true);
  });
});
