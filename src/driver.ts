/**
 * WebHID driver for the Valve Steam Controller.
 *
 * Sends raw HID feature reports to drive the controller's haptic actuators
 * as crude wheels. Up to four "slots" (paired controllers on a wireless
 * puck) are addressed in parallel.
 */

const STEAM_CONTROLLER_VENDOR_ID = 0x28de; // 10462
const CONTROLLER_USAGE_PAGE = 0xff00;
const CONTROLLER_USAGE = 0x0001;

export const REPORT_PLAY = 131;
export const REPORT_STOP = 129;

const PLAY_REPORT_LENGTH = 9;
const STOP_REPORT_LENGTH = 7;

export const MAX_GAIN = 200;

const LIVE_WINDOW_MS = 2000;
const POLL_INTERVAL_MS = 500;

const LINKED_BEFORE_KEY = "scr.linkedBefore";

export type DriverState = "unlinked" | "absent" | "linked" | "live";
export type StateListener = (state: DriverState) => void;

let openDevices: HIDDevice[] = [];
let scanning = false;
let currentState: DriverState = "unlinked";
let lastInputAt = 0;
let pollTimer: ReturnType<typeof setInterval> | null = null;
const listeners = new Set<StateListener>();
const inputHandlers = new WeakMap<HIDDevice, (e: HIDInputReportEvent) => void>();

let everLinked = false;
try {
  everLinked = localStorage.getItem(LINKED_BEFORE_KEY) === "1";
} catch {
  // localStorage may be unavailable in private mode
}

function rememberLinked(): void {
  if (everLinked) return;
  everLinked = true;
  try {
    localStorage.setItem(LINKED_BEFORE_KEY, "1");
  } catch {
    // ignore
  }
}

function computeState(): DriverState {
  if (openDevices.length === 0) return everLinked ? "absent" : "unlinked";
  if (lastInputAt && performance.now() - lastInputAt < LIVE_WINDOW_MS) return "live";
  return "linked";
}

function recomputeAndNotify(): void {
  const next = computeState();
  if (next === currentState) return;
  currentState = next;
  for (const listener of listeners) {
    try {
      listener(currentState);
    } catch (err) {
      console.warn(err);
    }
  }
}

export function getState(): DriverState {
  return currentState;
}

export function subscribe(listener: StateListener): () => void {
  listeners.add(listener);
  listener(currentState);
  return () => listeners.delete(listener);
}

function hasControllerCollection(device: HIDDevice): boolean {
  return device.collections.some(
    (c) => c.usagePage === CONTROLLER_USAGE_PAGE && c.usage === CONTROLLER_USAGE,
  );
}

function attachInputListener(device: HIDDevice): void {
  if (inputHandlers.has(device)) return;
  const handler = (): void => {
    lastInputAt = performance.now();
    recomputeAndNotify();
  };
  device.addEventListener("inputreport", handler);
  inputHandlers.set(device, handler);
}

function detachInputListener(device: HIDDevice): void {
  const handler = inputHandlers.get(device);
  if (!handler) return;
  device.removeEventListener("inputreport", handler);
  inputHandlers.delete(device);
}

/**
 * Convert a 0..3 logical slot index to the hardware slot byte.
 * Slot 0 → 4, 1 → 3, 2 → 0, 3 → 1.
 */
function slotToByte(slot: number): number {
  if (slot < 2) return slot === 0 ? 4 : 3;
  return slot - 2;
}

async function rescan(): Promise<number> {
  if (scanning) return openDevices.length;
  scanning = true;
  try {
    const all = await navigator.hid.getDevices();
    const matches = all.filter(
      (d) => d.vendorId === STEAM_CONTROLLER_VENDOR_ID && hasControllerCollection(d),
    );

    openDevices = [];
    for (const device of matches) {
      try {
        if (!device.opened) await device.open();
        attachInputListener(device);
        openDevices.push(device);
        rememberLinked();
      } catch (err) {
        console.warn("driver: open failed for one slot", err);
      }
    }
    return openDevices.length;
  } finally {
    scanning = false;
    recomputeAndNotify();
  }
}

async function onConnect(event: HIDConnectionEvent): Promise<void> {
  if (event.device.vendorId === STEAM_CONTROLLER_VENDOR_ID) await rescan();
}

function onDisconnect(event: HIDConnectionEvent): void {
  const device = event.device;
  detachInputListener(device);
  openDevices = openDevices.filter((d) => d !== device);
  recomputeAndNotify();
}

export async function init(): Promise<void> {
  if (!navigator.hid) return;
  navigator.hid.addEventListener("connect", onConnect);
  navigator.hid.addEventListener("disconnect", onDisconnect);
  await rescan();
  if (!pollTimer) pollTimer = setInterval(recomputeAndNotify, POLL_INTERVAL_MS);
}

export async function link(): Promise<number> {
  await navigator.hid.requestDevice({
    filters: [{ vendorId: STEAM_CONTROLLER_VENDOR_ID }],
  });
  return rescan();
}

type Report = Uint8Array<ArrayBuffer>;

function makeBuf(length: number): Report {
  return new Uint8Array(new ArrayBuffer(length));
}

function buildPlayReport(slot: number, freqHz: number, gain: number): Report {
  const clampedGain = Math.min(MAX_GAIN, Math.max(0, gain | 0));
  const buf = makeBuf(PLAY_REPORT_LENGTH);
  buf[0] = slotToByte(slot) & 0xff;
  buf[1] = (clampedGain - 128) & 0xff;
  buf[2] = freqHz & 0xff;
  buf[3] = (freqHz >> 8) & 0xff;
  buf[4] = 0xff;
  buf[5] = 0x7f;
  return buf;
}

function buildStopLraReport(slot: number): Report {
  const buf = makeBuf(PLAY_REPORT_LENGTH);
  buf[0] = slotToByte(slot) & 0xff;
  return buf;
}

function buildStopRumbleReport(slot: number): Report {
  const buf = makeBuf(STOP_REPORT_LENGTH);
  buf[0] = slotToByte(slot) & 0xff;
  return buf;
}

export async function play(slot: number, freqHz: number, gain: number): Promise<number> {
  const report = buildPlayReport(slot, freqHz, gain);
  let sent = 0;
  for (const device of openDevices) {
    try {
      await device.sendReport(REPORT_PLAY, report);
      sent++;
    } catch (err) {
      console.warn("driver: play sendReport failed on slot", err);
    }
  }
  return sent;
}

export async function stop(slot: number): Promise<number> {
  let sent = 0;
  if (slot >= 2) {
    const report = buildStopLraReport(slot);
    for (const device of openDevices) {
      try {
        await device.sendReport(REPORT_PLAY, report);
        sent++;
      } catch (err) {
        console.warn("driver: stop (LRA) sendReport failed on slot", err);
      }
    }
  } else {
    const report = buildStopRumbleReport(slot);
    for (const device of openDevices) {
      try {
        await device.sendReport(REPORT_STOP, report);
        sent++;
      } catch (err) {
        console.warn("driver: stop (rumble) sendReport failed on slot", err);
      }
    }
  }
  return sent;
}

export async function stopAll(): Promise<void> {
  for (let slot = 0; slot < 4; slot++) await stop(slot);
}

window.addEventListener("beforeunload", () => {
  try {
    void stopAll();
  } catch {
    // ignore
  }
});

export type Driver = {
  MAX_GAIN: typeof MAX_GAIN;
  REPORT_PLAY: typeof REPORT_PLAY;
  REPORT_STOP: typeof REPORT_STOP;
  getState: typeof getState;
  subscribe: typeof subscribe;
  init: typeof init;
  link: typeof link;
  play: typeof play;
  stop: typeof stop;
  stopAll: typeof stopAll;
};
