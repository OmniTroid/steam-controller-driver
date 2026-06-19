import * as driver from "./driver.ts";
import * as mixer from "./mixer.ts";
import { applyTranslations, initI18n, t } from "./i18n.ts";
import type { DriverState } from "./driver.ts";

const drv: driver.Driver = driver;
const mix: mixer.Mixer = mixer;

const KEY_TO_ACTION: Record<string, "forward" | "left" | "right"> = {
  KeyW: "forward",
  KeyA: "left",
  KeyD: "right",
  ArrowUp: "forward",
  ArrowLeft: "left",
  ArrowRight: "right",
};

const TEXT_INPUT_TYPES = new Set(["text", "number", "search", "email", "url", "password", "tel"]);

const $ = (id: string): HTMLElement => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`element #${id} not found`);
  return el;
};

type LogEntry = { t: string; msg: string; cls: string };
type LogSink = (entry: LogEntry) => void;

const logBuffer: LogEntry[] = [];
const LOG_BUFFER_CAP = 400;
let logSink: LogSink | null = null;

function log(msg: string, cls = ""): void {
  const entry: LogEntry = {
    t: new Date().toLocaleTimeString("en-GB"),
    msg,
    cls,
  };
  logBuffer.push(entry);
  if (logBuffer.length > LOG_BUFFER_CAP) logBuffer.shift();
  logSink?.(entry);
}

function showScreen(name: string): void {
  for (const screen of document.querySelectorAll<HTMLElement>(".screen")) {
    screen.hidden = screen.id !== `screen-${name}`;
  }
}

const STATE_TO_SCREEN: Record<DriverState, string> = {
  unlinked: "connect",
  absent: "connect",
  linked: "await",
  live: "drive",
};

let speedPct = 100;

const activeInputs = new Map<string, "forward" | "left" | "right">();

function refreshKeyHighlights(): void {
  const active = new Set(activeInputs.values());
  for (const el of document.querySelectorAll<HTMLElement>(".key[data-action]")) {
    el.classList.toggle("active", active.has(el.dataset.action as "forward" | "left" | "right"));
  }
}

function pushInputsToMixer(): void {
  refreshKeyHighlights();
  const active = new Set(activeInputs.values());
  mix.setInputs(drv, {
    forward: active.has("forward"),
    left: active.has("left"),
    right: active.has("right"),
  });
}

function pressInput(token: string, action: "forward" | "left" | "right"): void {
  if (activeInputs.has(token)) return;
  activeInputs.set(token, action);
  pushInputsToMixer();
}

function releaseInput(token: string): void {
  if (activeInputs.delete(token)) pushInputsToMixer();
}

async function emergencyStop(): Promise<void> {
  activeInputs.clear();
  refreshKeyHighlights();
  await mix.halt(drv);
  await drv.stopAll();
  log(t("log.estop"), "err");
}

function setSpeed(pct: number): void {
  speedPct = Math.max(10, Math.min(100, pct));
  $("speed-value").textContent = String(speedPct);
  const bars = [...$("speed-meter").children];
  bars.forEach((bar, i) => bar.classList.toggle("on", 10 * (i + 1) <= speedPct));
  mix.setSpeed(speedPct / 100);
}

function buildSpeedMeter(): void {
  const meter = $("speed-meter");
  for (let i = 0; i < 10; i++) meter.appendChild(document.createElement("i"));
}

function isTypingInTextInput(): boolean {
  const el = document.activeElement;
  if (!el) return false;
  if (el.tagName === "TEXTAREA") return true;
  if (el.tagName === "INPUT") return TEXT_INPUT_TYPES.has((el as HTMLInputElement).type);
  return false;
}

function bindKeyboard(): void {
  document.addEventListener("keydown", (e) => {
    if (isTypingInTextInput()) return;

    if (e.code === "Space") {
      e.preventDefault();
      $("btn-estop").classList.add("active");
      if (!e.repeat) void emergencyStop();
      return;
    }
    if (e.key === "m" || e.key === "M") {
      if (!e.repeat) void toggleDevDrawer();
      return;
    }
    if (e.key === "+" || e.key === "=") {
      setSpeed(speedPct + 10);
      return;
    }
    if (e.key === "-" || e.key === "_") {
      setSpeed(speedPct - 10);
      return;
    }

    const action = KEY_TO_ACTION[e.code];
    if (action && !e.repeat) {
      e.preventDefault();
      pressInput(e.code, action);
    }
  });

  document.addEventListener("keyup", (e) => {
    if (e.code === "Space") $("btn-estop").classList.remove("active");
    if (KEY_TO_ACTION[e.code]) releaseInput(e.code);
  });

  window.addEventListener("blur", () => {
    $("btn-estop").classList.remove("active");
    if (activeInputs.size > 0) {
      activeInputs.clear();
      pushInputsToMixer();
    }
  });
}

function bindPointerButtons(): void {
  for (const key of document.querySelectorAll<HTMLElement>(".key[data-action]")) {
    const action = key.dataset.action as "forward" | "left" | "right";

    key.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      key.setPointerCapture(e.pointerId);
      pressInput(`ptr${e.pointerId}`, action);
    });

    const release = (e: PointerEvent): void => releaseInput(`ptr${e.pointerId}`);
    key.addEventListener("pointerup", release);
    key.addEventListener("pointercancel", release);
  }
}

function bindControls(): void {
  ($("speed-dec") as HTMLButtonElement).onclick = () => setSpeed(speedPct - 10);
  ($("speed-inc") as HTMLButtonElement).onclick = () => setSpeed(speedPct + 10);
  ($("btn-estop") as HTMLButtonElement).onclick = () => void emergencyStop();

  ($("btn-connect") as HTMLButtonElement).onclick = async () => {
    const status = $("connect-status");
    status.textContent = "";
    try {
      const count = await drv.link();
      if (count === 0) status.textContent = t("connect.errNoDevice");
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      status.textContent = t("connect.errFailed", { message });
      log(t("log.linkError", { message }), "err");
    }
  };

  ($("dev-link") as HTMLAnchorElement).onclick = (e) => {
    e.preventDefault();
    void toggleDevDrawer();
  };
}

type DevModule = {
  mount(host: HTMLElement, ctx: {
    drv: driver.Driver;
    mix: mixer.Mixer;
    log: (msg: string, cls?: string) => void;
    logLines: LogEntry[];
    setLogSink: (sink: LogSink | null) => void;
    onClose: () => void;
  }): void;
};

let devMounted = false;

async function toggleDevDrawer(force?: boolean): Promise<void> {
  const drawer = $("dev-drawer") as HTMLElement;
  const nextVisible = force ?? drawer.hidden;

  if (nextVisible && !devMounted) {
    const mod = (await import("./dev.ts")) as DevModule;
    mod.mount(drawer, {
      drv,
      mix,
      log,
      logLines: logBuffer,
      setLogSink: (sink) => {
        logSink = sink;
      },
      onClose: () => void toggleDevDrawer(false),
    });
    devMounted = true;
  }
  drawer.hidden = !nextVisible;
}

function onStateChange(state: DriverState): void {
  log(t("log.state", { state }));

  const chip = $("conn-chip");
  const showChip = state === "linked" || state === "live";
  chip.hidden = !showChip;
  chip.classList.toggle("is-live", state === "live");
  if (showChip) {
    $("conn-chip-text").textContent = t(state === "live" ? "chip.connected" : "chip.linked");
  }

  if (state === "unlinked" || state === "absent") {
    const screen = state === "absent" ? "absent" : "connect";
    $("connect-title").textContent = t(`${screen}.title`);
    $("connect-lede").innerHTML = t(`${screen}.lede`);
    $("connect-hint").innerHTML = t(`${screen}.hint`);
  }

  if (state !== "live" && activeInputs.size > 0) {
    activeInputs.clear();
    pushInputsToMixer();
  }

  showScreen(STATE_TO_SCREEN[state] ?? "connect");
}

async function bootstrap(): Promise<void> {
  await initI18n();
  applyTranslations();

  buildSpeedMeter();
  bindKeyboard();
  bindPointerButtons();
  bindControls();
  setSpeed(100);

  console.log("%cHOPE", "font-weight:700;letter-spacing:.3em;color:#ff6a00");

  if (!navigator.hid) {
    showScreen("unsupported");
    return;
  }

  drv.subscribe(onStateChange);
  await drv.init();

  const queryScreen = new URLSearchParams(location.search).get("screen");
  if (queryScreen) showScreen(queryScreen);
}

void bootstrap();

export { t };
