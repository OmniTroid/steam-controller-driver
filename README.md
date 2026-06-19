# steam-controller-driver

De-uglified TypeScript port of the **Steam Controller RC** web app — a single-page
WebHID toy that drives a Valve Steam Controller wheeled mod by pulsing its rumble
motors. Reconstructed from a saved minified Vite bundle.

## Stack

- [Bun](https://bun.sh) (runtime, package manager, bundler, dev server)
- TypeScript with `strict` + `noUncheckedIndexedAccess`
- [i18next](https://www.i18next.com) for copy
- No framework — direct DOM with `data-i18n*` attributes

## Layout

```
src/
  index.html         entry, drives `bun --hot`
  main.ts            DOM glue, keyboard/pointer, screen state machine
  driver.ts          WebHID Steam Controller driver
  mixer.ts           drive mixer + tuning persistence
  i18n.ts            i18next bootstrap + applyTranslations()
  locales/en.ts      English string bundle
  dev.ts             lazy-loaded dev drawer (stub)
  styles.css         carry-over from the original site
  hero.png, hero_sad.png
```

## Run

```sh
bun install
bun dev        # http://localhost:3000
bun run build  # → dist/
bun run typecheck
```

WebHID requires a Chromium-based browser served over `localhost` or HTTPS.

## Notes

- The original site lazy-loaded a richer dev panel as `dev-CHvHANJo.js`. That
  chunk wasn't in the saved page, so `src/dev.ts` is a minimal stub that
  matches the `mount()` interface — replace freely.
- Tuning is persisted to `localStorage` under `scr.tuning`; a "linked before"
  flag lives at `scr.linkedBefore`.
