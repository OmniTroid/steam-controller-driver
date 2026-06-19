export const en = {
  SC: "Steam Controller",
  app: {
    title: "$t(SC) RC",
    subtitle: "Remote Control",
  },
  chip: {
    linked: "controller linked",
    connected: "controller connected",
  },
  unsupported: {
    title: "Unfortunately your device is not supported",
    lede:
      "This page drives the $t(SC) over WebHID, which this browser doesn't provide.<br>" +
      "Open it in <strong>Chrome, Edge, or another Chromium-based browser</strong> to take the wheel.",
  },
  connect: {
    title: "Link your controller",
    lede:
      "This page turns the $t(SC) into a tiny RC car by pulsing its rumble motors — " +
      "the browser just needs your permission to talk to it first.",
    button: "Select a controller",
    hint: "Click the button above and choose <strong>“$t(SC)”</strong><br>in your browser's device picker.",
    errNoDevice: "No controller picked — choose the “$t(SC)” entry in the dialog.",
    errFailed: "Could not link: {{message}}",
  },
  absent: {
    title: "Connect your controller",
    lede:
      "Previously linked controller is not plugged in.<br>" +
      "Connect your $t(SC) — plug its wireless puck into a USB port, or wire the controller up directly — and it'll come back online.",
    hint:
      "Plugged in a different puck or controller?<br>" +
      "Click <strong>the button above</strong> to grant access to it.",
  },
  await: {
    title: "Turn on your controller",
    lede:
      "Your $t(SC) is linked but powered off.<br>" +
      "Switch it on (or plug in its wireless puck) and driving unlocks automatically.",
  },
  drive: {
    fwd: "fwd",
    left: "left",
    right: "right",
    na: "n/a",
    noReverseTitle: "Reverse is not supported",
    stop: "STOP",
    stopSub: "space · in case of emergency",
    stopTitle: "Emergency stop (Space)",
    caption: "Use <strong>WASD</strong> or the arrow keys to drive",
    noReverse: "no reverse on this car",
    speedLabel: "Speed",
    slowerTitle: "Slower (−)",
    fasterTitle: "Faster (+)",
  },
  footer: {
    disclaimer:
      "Provided as-is with <strong>no warranty</strong> — we are not responsible for any damage to your controller " +
      "or anything it drives into. Driving rubs the controller against the floor and will cause wear and tear; " +
      "perfectly flat, smooth surfaces are preferable. Drive safely and obey all living-room traffic laws — " +
      "always yield to scientists and pet headcrabs.",
    devLink: "dev",
    devLinkTitle: "Developer tools (m)",
  },
  dev: {
    drawerLabel: "Developer tools",
    title: "DEV TOOLS",
    toggleHint: "press <kbd>m</kbd> to toggle",
    close: "Close",
    calibration: "Calibration",
    ch0: "0 · R rumble",
    ch1: "1 · L rumble",
    ch2: "2 · L pad",
    ch3: "3 · R pad",
    freq: "Freq",
    gain: "Gain",
    pulse: "Pulse",
    play: "▶ Play",
    stop: "■ Stop",
    pulseBtn: "↺ Pulse",
    cycle: "Cycle 4 channels",
    tuning: "Drive tuning",
    resetDefaults: "Reset defaults",
    console: "Console",
    tun: {
      freqHz: "Frequency",
      gainMax: "Max gain",
      gainMin: "Min gain",
      steerAuthority: "Steer authority",
      detuneHz: "Inner detune",
      throttleRampMs: "Throttle ramp",
      steerRampMs: "Steer ramp",
      releaseRampMs: "Release ramp",
      tickMs: "Tick interval",
    },
  },
  log: {
    estop: "EMERGENCY STOP",
    state: "state: {{state}}",
    linkError: "link error: {{message}}",
    tuningSaved: "tuning saved",
    tuningSaveError: "tuning save error: {{message}}",
  },
} as const;

export type Translation = typeof en;
