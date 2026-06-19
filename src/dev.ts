/**
 * Developer drawer — minimal placeholder.
 *
 * The original site lazy-loads a much richer dev panel (calibration sliders,
 * tuning editors, console). The compiled chunk for that panel was not part
 * of the saved page, so this stub just exposes a tiny console + halt button
 * that matches the `mount()` interface main.ts expects.
 */

import type { Driver } from "./driver.ts";
import type { Mixer, Tuning } from "./mixer.ts";

type LogEntry = { t: string; msg: string; cls: string };
type LogSink = (entry: LogEntry) => void;

export type DevMountContext = {
  drv: Driver;
  mix: Mixer;
  log: (msg: string, cls?: string) => void;
  logLines: LogEntry[];
  setLogSink: (sink: LogSink | null) => void;
  onClose: () => void;
};

export function mount(host: HTMLElement, ctx: DevMountContext): void {
  host.innerHTML = "";
  host.classList.add("dev-drawer");

  const header = document.createElement("header");
  header.innerHTML = "<strong>DEV TOOLS</strong>";

  const closeBtn = document.createElement("button");
  closeBtn.textContent = "Close";
  closeBtn.onclick = ctx.onClose;
  header.appendChild(closeBtn);

  const haltBtn = document.createElement("button");
  haltBtn.textContent = "Halt motors";
  haltBtn.onclick = () => void ctx.mix.halt(ctx.drv);

  const tuningPre = document.createElement("pre");
  tuningPre.textContent = JSON.stringify(ctx.mix.getTuning() satisfies Tuning, null, 2);

  const consoleBox = document.createElement("pre");
  consoleBox.className = "dev-console";
  consoleBox.textContent = ctx.logLines.map(formatLine).join("\n");

  ctx.setLogSink((entry) => {
    consoleBox.textContent += "\n" + formatLine(entry);
    consoleBox.scrollTop = consoleBox.scrollHeight;
  });

  host.append(header, haltBtn, tuningPre, consoleBox);
}

function formatLine(e: LogEntry): string {
  return `[${e.t}] ${e.cls ? `(${e.cls}) ` : ""}${e.msg}`;
}
