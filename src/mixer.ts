/**
 * Drive mixer: converts directional inputs into per-motor (freq, gain) commands.
 *
 * Channel mapping (matches the driver's logical slot numbering):
 *   CH_RIGHT_MOTOR = 0
 *   CH_LEFT_MOTOR  = 1
 *
 * A tick loop runs while any input is non-zero, rolls throttle/steer toward
 * targets with separate ramp rates, and asymmetrically attenuates the inside
 * wheel by `steerAuthority` for differential steering. Optional `detuneHz`
 * shifts the inside wheel's frequency for an audible / haptic differential.
 */

import type { Driver } from "./driver.ts";

export const CH_RIGHT_MOTOR = 0;
export const CH_LEFT_MOTOR = 1;

const STORAGE_KEY = "scr.tuning";

export type Tuning = {
  freqHz: number;
  gainMax: number;
  gainMin: number;
  steerAuthority: number;
  detuneHz: number;
  throttleRampMs: number;
  steerRampMs: number;
  releaseRampMs: number;
  tickMs: number;
};

const DEFAULT_TUNING: Tuning = {
  freqHz: 70,
  gainMax: 200,
  gainMin: 80,
  steerAuthority: 0.7,
  detuneHz: 0,
  throttleRampMs: 0,
  steerRampMs: 0,
  releaseRampMs: 0,
  tickMs: 20,
};

const TUNING_LIMITS: Record<keyof Tuning, [number, number]> = {
  freqHz: [20, 800],
  gainMax: [0, 200],
  gainMin: [0, 200],
  steerAuthority: [0, 1],
  detuneHz: [-200, 200],
  throttleRampMs: [0, 5000],
  steerRampMs: [0, 5000],
  releaseRampMs: [0, 5000],
  tickMs: [20, 250],
};

export type Inputs = {
  forward?: boolean;
  left?: boolean;
  right?: boolean;
};

let tuning: Tuning | null = null;
let driver: Driver | null = null;
let tickTimer: ReturnType<typeof setInterval> | null = null;

let lastTickAt = 0;
let speedScale = 1;

let throttleTarget = 0;
let steerTarget = 0;
let throttleActual = 0;
let steerActual = 0;

let sending = false;

type ChannelState = { freqHz: number; gain: number };
const channelState = new Map<number, ChannelState>();

function loadTuning(): Tuning {
  if (tuning) return tuning;
  let next: Tuning;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    next = raw ? { ...DEFAULT_TUNING, ...JSON.parse(raw) } : { ...DEFAULT_TUNING };
  } catch (err) {
    console.warn("scr.tuning: parse failed, falling back to defaults", err);
    next = { ...DEFAULT_TUNING };
  }
  tuning = next;
  return next;
}

export function getTuning(): Tuning {
  return { ...loadTuning() };
}

export function setTuning(patch: Partial<Tuning>): void {
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
    throw new Error("tuning must be a JSON object");
  }
  for (const key of Object.keys(patch) as (keyof Tuning)[]) {
    if (!(key in DEFAULT_TUNING)) throw new Error(`unknown tuning key "${key}"`);
    if (!Number.isFinite(patch[key])) throw new Error(`tuning "${key}" must be a number`);
  }

  const merged: Tuning = { ...loadTuning(), ...patch };
  for (const k of Object.keys(TUNING_LIMITS) as (keyof Tuning)[]) {
    const [lo, hi] = TUNING_LIMITS[k];
    merged[k] = Math.max(lo, Math.min(hi, merged[k]));
  }
  merged.gainMin = Math.min(merged.gainMin, merged.gainMax);

  tuning = merged;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(tuning));
  if (tickTimer) restartTick();
}

export function resetTuning(): Tuning {
  localStorage.removeItem(STORAGE_KEY);
  tuning = { ...DEFAULT_TUNING };
  return getTuning();
}

export function setSpeed(value: number): void {
  speedScale = Math.max(0, Math.min(1, value));
}

export function setInputs(drv: Driver, { forward = false, left = false, right = false }: Inputs = {}): void {
  driver = drv;
  throttleTarget = forward ? 1 : 0;
  steerTarget = (right ? 1 : 0) - (left ? 1 : 0);
  if (!tickTimer) restartTick();
}

export async function halt(drv: Driver): Promise<void> {
  driver = drv;
  throttleTarget = 0;
  steerTarget = 0;
  throttleActual = 0;
  steerActual = 0;
  stopTick();
  channelState.clear();
  for (const ch of [CH_LEFT_MOTOR, CH_RIGHT_MOTOR]) {
    await driver.stop(ch);
  }
}

function restartTick(): void {
  stopTick();
  lastTickAt = performance.now();
  tickTimer = setInterval(tick, loadTuning().tickMs);
}

function stopTick(): void {
  if (tickTimer) clearInterval(tickTimer);
  tickTimer = null;
}

/**
 * Ease `actual` toward `target` over `elapsedMs`. Going positive (engaging)
 * uses `engageRampMs`; going negative (releasing) uses `releaseRampMs`.
 */
function rampToward(
  actual: number,
  target: number,
  elapsedMs: number,
  engageRampMs: number,
  releaseRampMs: number,
): number {
  const rampMs = Math.abs(target) >= Math.abs(actual) ? engageRampMs : releaseRampMs;
  const step = rampMs > 0 ? elapsedMs / rampMs : 2;
  const delta = target - actual;
  if (Math.abs(delta) <= step) return target;
  return actual + Math.sign(delta) * step;
}

function gainFor(intensity: number, t: Tuning): number {
  const scaled = Math.max(0, Math.min(1, intensity)) * speedScale;
  if (scaled < 0.02) return 0;
  return Math.round(t.gainMin + scaled * (t.gainMax - t.gainMin));
}

async function sendChannel(channel: number, freqHz: number, gain: number): Promise<void> {
  if (!driver) return;
  const prev = channelState.get(channel);
  if (prev && prev.gain === gain && prev.freqHz === freqHz) return;

  if (gain === 0) {
    if (!prev || prev.gain > 0) await driver.stop(channel);
  } else {
    await driver.play(channel, freqHz, gain);
  }
  channelState.set(channel, { freqHz, gain });
}

async function tick(): Promise<void> {
  if (sending || !driver) return;

  const now = performance.now();
  const elapsed = now - lastTickAt;
  lastTickAt = now;

  const t = loadTuning();
  throttleActual = rampToward(throttleActual, throttleTarget, elapsed, t.throttleRampMs, t.releaseRampMs);
  steerActual = rampToward(steerActual, steerTarget, elapsed, t.steerRampMs, t.releaseRampMs);

  const steerMag = Math.abs(steerActual);
  const outerIntensity = Math.max(throttleActual, steerMag);
  const innerIntensity = throttleActual * (1 - t.steerAuthority * steerMag);

  const innerChannel = steerActual >= 0 ? CH_RIGHT_MOTOR : CH_LEFT_MOTOR;
  const perChannel: Record<number, number> = {
    [CH_LEFT_MOTOR]: innerChannel === CH_LEFT_MOTOR ? innerIntensity : outerIntensity,
    [CH_RIGHT_MOTOR]: innerChannel === CH_RIGHT_MOTOR ? innerIntensity : outerIntensity,
  };

  sending = true;
  try {
    for (const ch of [CH_LEFT_MOTOR, CH_RIGHT_MOTOR]) {
      const freq = Math.round(t.freqHz + (ch === innerChannel ? t.detuneHz * steerMag : 0));
      await sendChannel(ch, freq, gainFor(perChannel[ch] ?? 0, t));
    }
  } finally {
    sending = false;
  }

  if (!throttleActual && !steerActual && !throttleTarget && !steerTarget) stopTick();
}

export type Mixer = {
  CH_LEFT_MOTOR: typeof CH_LEFT_MOTOR;
  CH_RIGHT_MOTOR: typeof CH_RIGHT_MOTOR;
  getTuning: typeof getTuning;
  setTuning: typeof setTuning;
  resetTuning: typeof resetTuning;
  setSpeed: typeof setSpeed;
  setInputs: typeof setInputs;
  halt: typeof halt;
};
