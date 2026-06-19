import i18next, { type TOptions } from "i18next";
import { en } from "./locales/en.ts";

export async function initI18n(): Promise<void> {
  await i18next.init({
    lng: "en",
    fallbackLng: "en",
    resources: { en: { translation: en } },
    interpolation: { escapeValue: false },
  });
}

export function t(key: string, options?: TOptions): string {
  return i18next.t(key, options) as string;
}

/**
 * Apply translations to elements decorated with data-i18n* attributes.
 *  - data-i18n           → textContent
 *  - data-i18n-html      → innerHTML (used for strings with markup)
 *  - data-i18n-title     → title attribute
 *  - data-i18n-label     → aria-label attribute
 */
export function applyTranslations(root: ParentNode = document): void {
  document.documentElement.lang = i18next.language;
  document.title = t("app.title");

  for (const el of root.querySelectorAll<HTMLElement>("[data-i18n]")) {
    const key = el.dataset.i18n;
    if (key) el.textContent = t(key);
  }
  for (const el of root.querySelectorAll<HTMLElement>("[data-i18n-html]")) {
    const key = el.dataset.i18nHtml;
    if (key) el.innerHTML = t(key);
  }
  for (const el of root.querySelectorAll<HTMLElement>("[data-i18n-title]")) {
    const key = el.dataset.i18nTitle;
    if (key) el.title = t(key);
  }
  for (const el of root.querySelectorAll<HTMLElement>("[data-i18n-label]")) {
    const key = el.dataset.i18nLabel;
    if (key) el.setAttribute("aria-label", t(key));
  }
}
