import { getFunctions, httpsCallable } from 'firebase/functions';
import { FirebaseError } from 'firebase/app';
import { app } from '../lib/firebase';

/**
 * Official reports are turned into PDF by headless Chrome in the renderReportPdf
 * Cloud Function, from the same HTML and print CSS as the on-screen "Print /
 * Save as PDF". The PDF keeps real, searchable Odia text and the print page breaks.
 */
const render = httpsCallable<{ html: string; css: string }, { pdf: string }>(
  getFunctions(app, 'asia-south1'), 'renderReportPdf', { timeout: 90000 },
);

/** The app's CSS rules, print rules included. Fonts are supplied by the function. */
export function collectReportCss(): string {
  const parts: string[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    let rules: CSSRuleList;
    try { rules = sheet.cssRules; } catch { continue; }
    for (const rule of Array.from(rules)) {
      if (rule instanceof CSSFontFaceRule) continue;
      parts.push(rule.cssText);
    }
  }
  return parts.join('\n');
}

async function toDataUrl(src: string): Promise<string> {
  const response = await fetch(src);
  if (!response.ok) throw new Error(`Could not load a report image (${response.status}).`);
  const blob = await response.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Could not read a report image.'));
    reader.readAsDataURL(blob);
  });
}

/** The function loads nothing from the network, so every image is sent inline. */
async function inlineImages(root: HTMLElement) {
  await Promise.all(Array.from(root.querySelectorAll('img'), async image => {
    const src = image.getAttribute('src') ?? '';
    if (!src) { image.remove(); return; }
    if (!src.startsWith('data:')) image.setAttribute('src', await toDataUrl(image.src || src));
    image.removeAttribute('srcset');
  }));
}

function base64ToBytes(base64: string) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

/** Renders a prepared report snapshot (already cleaned and numbered) on the server. */
export async function renderReportPdfOnServer(snapshot: HTMLElement): Promise<Uint8Array> {
  const page = snapshot.cloneNode(true) as HTMLElement;
  page.setAttribute('data-print-target', '');
  await inlineImages(page);
  const { data } = await render({ html: page.outerHTML, css: collectReportCss() });
  if (!data?.pdf) throw new Error('The report PDF was empty.');
  return base64ToBytes(data.pdf);
}

/** True when the function could not be reached (not deployed yet, offline, or timed out). */
export function serverPdfUnavailable(error: unknown) {
  if (error instanceof FirebaseError) {
    return ['functions/not-found', 'functions/unavailable', 'functions/internal', 'functions/deadline-exceeded', 'functions/unknown'].includes(error.code);
  }
  return error instanceof TypeError || (error instanceof Error && /report image/.test(error.message));
}
