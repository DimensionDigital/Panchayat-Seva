import type { Db } from "../persistence/db";
import { isUniqueViolation } from "../persistence/db";

export interface LimitConfig {
  conversational: number;
  conversationalSeconds: number;
  burst: number;
  burstSeconds: number;
  cooldownSeconds: number;
}

export interface LimitDecision {
  allow: boolean;
  warn: boolean;
  retrySeconds: number;
}

export function decideLimit(
  input: {
    burstCount: number;
    conversationalCount: number;
    cooldownUntil: number | null;
    strikes: number;
    warned: boolean;
  },
  config: LimitConfig,
  now: number,
): { decision: LimitDecision; cooldownUntil: number | null; strikes: number; warned: boolean } {
  if (input.cooldownUntil && input.cooldownUntil > now) {
    const retrySeconds = Math.max(1, Math.ceil((input.cooldownUntil - now) / 1000));
    return {
      decision: { allow: false, warn: !input.warned, retrySeconds },
      cooldownUntil: input.cooldownUntil,
      strikes: input.strikes,
      warned: true,
    };
  }
  if (input.burstCount > config.burst || input.conversationalCount > config.conversational) {
    const recent = input.cooldownUntil !== null && now - input.cooldownUntil <= config.conversationalSeconds * 1000;
    const strikes = Math.min((recent ? input.strikes : 0) + 1, 6);
    const retrySeconds = config.cooldownSeconds * strikes;
    return {
      decision: { allow: false, warn: true, retrySeconds },
      cooldownUntil: now + retrySeconds * 1000,
      strikes,
      warned: true,
    };
  }
  const expired = input.cooldownUntil !== null && now - input.cooldownUntil > config.conversationalSeconds * 1000;
  return {
    decision: { allow: true, warn: false, retrySeconds: 0 },
    cooldownUntil: null,
    strikes: expired ? 0 : input.strikes,
    warned: false,
  };
}

export async function consumeRate(db: Db, bucketKey: string, limit: number, windowSeconds: number): Promise<boolean> {
  const count = await incrementBucket(db, bucketKey, windowSeconds);
  return count <= limit;
}

export async function admitCitizen(db: Db, waId: string, config: LimitConfig, now = Date.now()): Promise<LimitDecision> {
  const guardKey = `guard:${waId}`;
  const epoch = new Date(0);
  const guard = await db.rateLimitBucket.upsert({
    where: { bucketKey_windowStart: { bucketKey: guardKey, windowStart: epoch } },
    create: { bucketKey: guardKey, windowStart: epoch, count: 0 },
    update: {},
  });
  const cooling = guard.cooldownUntil && guard.cooldownUntil.getTime() > now;
  if (cooling) {
    const decided = decideLimit(
      {
        burstCount: 0,
        conversationalCount: 0,
        cooldownUntil: guard.cooldownUntil?.getTime() ?? null,
        strikes: guard.strikes,
        warned: guard.warned,
      },
      config,
      now,
    );
    if (!guard.warned) {
      await db.rateLimitBucket.update({
        where: { bucketKey_windowStart: { bucketKey: guardKey, windowStart: epoch } },
        data: { warned: true },
      });
    }
    return decided.decision;
  }
  const burstCount = await incrementBucket(db, `burst:${waId}`, config.burstSeconds);
  const conversationalCount = await incrementBucket(db, `conv:${waId}`, config.conversationalSeconds);
  const decided = decideLimit(
    {
      burstCount,
      conversationalCount,
      cooldownUntil: guard.cooldownUntil?.getTime() ?? null,
      strikes: guard.strikes,
      warned: false,
    },
    config,
    now,
  );
  await db.rateLimitBucket.update({
    where: { bucketKey_windowStart: { bucketKey: guardKey, windowStart: epoch } },
    data: {
      cooldownUntil: decided.cooldownUntil ? new Date(decided.cooldownUntil) : null,
      strikes: decided.strikes,
      warned: decided.warned,
    },
  });
  return decided.decision;
}

async function incrementBucket(db: Db, bucketKey: string, windowSeconds: number): Promise<number> {
  const windowMs = windowSeconds * 1000;
  const windowStart = new Date(Math.floor(Date.now() / windowMs) * windowMs);
  try {
    const row = await db.rateLimitBucket.upsert({
      where: { bucketKey_windowStart: { bucketKey, windowStart } },
      create: { bucketKey, windowStart, count: 1 },
      update: { count: { increment: 1 } },
    });
    return row.count;
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const row = await db.rateLimitBucket.update({
      where: { bucketKey_windowStart: { bucketKey, windowStart } },
      data: { count: { increment: 1 } },
    });
    return row.count;
  }
}
