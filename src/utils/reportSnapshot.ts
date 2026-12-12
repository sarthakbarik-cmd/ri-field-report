import DOMPurify from 'dompurify';
import { letterNumberLine } from './dispatchLetter';

/**
 * Issued reports are kept as the page itself (HTML, styled by the app's CSS when
 * printed) instead of a PDF. These helpers capture that page, mark it with the
 * Dispatch number, and print it again with the browser.
 */

export type IssueMark = { number: number; date: string; rev?: number; language: 'en' | 'or' };

const issueLineAttribute = 'data-issue-line';
const footerStyleId = 'report-print-footer';

export function issueLineText({ number, date, rev, language }: IssueMark) {
  return letterNumberLine(language, rev ? `${number} (Rev. ${rev})` : String(number), date);
}

function issueLine(mark: IssueMark) {
  const line = document.createElement('p');
  line.setAttribute(issueLineAttribute, '');
  line.className = 'mb-2 text-right text-sm font-semibold';
  line.textContent = issueLineText(mark);
  return line;
}

/** Where the number line goes: inside the first printed page section if the report has them (they never split). */
function lineHost(page: Element) {
  return page.querySelector(':scope > .pdf-page') ?? page;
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

/** Form controls keep their value only as a live property: write it into the copy as text. */
function controlsToText(report: Element, page: Element) {
  const live = report.querySelectorAll('input, textarea, select');
  page.querySelectorAll('input, textarea, select').forEach((control, index) => {
    const source = live[index] as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | undefined;
    if (source instanceof HTMLInputElement && ['checkbox', 'radio'].includes(source.type)) {
      control.replaceWith(source.checked ? '☑' : '☐');
      return;
    }
    const text = document.createElement('span');
    text.textContent = source instanceof HTMLSelectElement ? source.selectedOptions[0]?.textContent ?? '' : source?.value ?? '';
    control.replaceWith(text);
  });
}

/** The page as issued, before its number line: no buttons or form controls, images kept inside it. */
export async function captureReportPage(report: HTMLElement) {
  const page = report.cloneNode(true) as HTMLElement;
  controlsToText(report, page);
  page.querySelectorAll(`button, .print\\:hidden, [hidden], script, [${issueLineAttribute}]`).forEach(element => element.remove());
  page.querySelectorAll('canvas').forEach(canvas => canvas.remove());
  await Promise.all(Array.from(page.querySelectorAll('img'), async image => {
    const src = image.getAttribute('src') ?? '';
    if (!src) { image.remove(); return; }
    if (!src.startsWith('data:')) image.setAttribute('src', await toDataUrl(new URL(src, document.baseURI).href));
    image.removeAttribute('srcset');
  }));
  page.removeAttribute('data-print-target');
  page.removeAttribute('data-report-source');
  return page.outerHTML;
}

const numberText = ({ number, rev }: IssueMark) => rev ? `${number} (Rev. ${rev})` : String(number);

/**
 * Writes the number into the report's own number slot if it has one (Khana-2's number line, Legal Heir's
 * Letter No. / Date); otherwise adds a number line at the top. Returns a function that restores the page.
 */
function markPage(page: Element, mark: IssueMark) {
  const restore: (() => void)[] = [];
  const set = (element: Element, text: string) => {
    const before = element.textContent;
    element.textContent = text;
    restore.push(() => { element.textContent = before; });
  };
  const line = page.querySelector('[data-draft-dispatch]');
  const number = page.querySelector('[data-dispatch-number]');
  const date = page.querySelector('[data-dispatch-date]');
  // The slot is not pre-wrapped: keep the gap before the date with em spaces.
  if (line) set(line, issueLineText(mark).replace(/ {2,}/, '\u2003\u2003'));
  if (number) set(number, `Letter No.: ${numberText(mark)}`);
  if (date) set(date, `Date: ${displayDate(mark.date)}`);
  if (!line && !number) {
    const added = page.ownerDocument.importNode(issueLine(mark), true);
    lineHost(page).prepend(added);
    restore.push(() => added.remove());
  }
  return () => restore.reverse().forEach(undo => undo());
}

/** Puts the Dispatch number on a captured page. */
export function withIssueLine(html: string, mark: IssueMark) {
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  const page = parsed.body.firstElementChild;
  if (!page) throw new Error('The report page is empty.');
  page.querySelectorAll(`[${issueLineAttribute}]`).forEach(element => element.remove());
  markPage(page, mark);
  return page.outerHTML;
}

/** Dispatch letters are captured with ⟦N⟧ / ⟦D⟧ where the number and date go; this fills them in. */
export const LETTER_NUMBER_TOKEN = '⟦N⟧';
export const LETTER_DATE_TOKEN = '⟦D⟧';
export function fillLetterTokens(html: string, mark: IssueMark) {
  const local = (text: string) => mark.language === 'or' ? text.replace(/[0-9]/g, digit => '୦୧୨୩୪୫୬୭୮୯'[Number(digit)]) : text;
  return html.split(LETTER_NUMBER_TOKEN).join(local(numberText(mark))).split(LETTER_DATE_TOKEN).join(local(displayDate(mark.date)));
}

/** Visible text of a report, for telling whether the case changed after issue. */
export function reportText(root: Element) {
  const copy = root.cloneNode(true) as Element;
  controlsToText(root, copy);
  copy.querySelectorAll(`button, .print\\:hidden, [hidden], [${issueLineAttribute}]`).forEach(element => element.remove());
  return (copy.textContent ?? '').replace(/\s+/g, ' ').trim();
}

export function snapshotText(html: string) {
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  return reportText(parsed.body.firstElementChild ?? parsed.body);
}

function setFooter(text: string) {
  document.getElementById(footerStyleId)?.remove();
  if (!text) return () => {};
  const style = document.createElement('style');
  style.id = footerStyleId;
  // Chrome and Edge print @page margin boxes on every page; other browsers show the line once below.
  style.textContent = `@media print { @page { @bottom-center { content: ${JSON.stringify(text)}; font: 8pt sans-serif; color: #444; } } }`;
  document.head.append(style);
  return () => style.remove();
}

let printing = false;

/** Chromium 131+ (Chrome, Edge) prints @page margin boxes, so the footer repeats on every page there. */
function pageMarginBoxes() {
  const brands = (navigator as Navigator & { userAgentData?: { brands: { brand: string; version: string }[] } }).userAgentData?.brands ?? [];
  return brands.some(item => item.brand === 'Chromium' && Number(item.version) >= 131);
}

function printElement(target: HTMLElement, footer: string, dispose: () => void) {
  const removeFooter = setFooter(footer);
  let note: HTMLElement | undefined;
  if (footer && !pageMarginBoxes()) {
    note = document.createElement('p');
    note.className = 'report-print-footer-note';
    note.textContent = footer;
    target.append(note);
  }
  target.setAttribute('data-print-target', '');
  const cleanup = () => {
    window.removeEventListener('afterprint', cleanup);
    target.removeAttribute('data-print-target');
    note?.remove();
    removeFooter();
    dispose();
    printing = false;
  };
  window.addEventListener('afterprint', cleanup, { once: true });
  try { window.print(); } catch (error) { cleanup(); throw error; }
}

async function ready(root: HTMLElement) {
  await document.fonts.ready;
  await Promise.all(Array.from(root.querySelectorAll('img'), image => image.decode().catch(() => undefined)));
}

/** Prints the live report, with the number line (if issued) and a footer label. */
export async function printLiveReport(targetId: string, mark?: IssueMark, footer = '') {
  const target = document.getElementById(targetId);
  if (!target || printing) return;
  printing = true;
  // The slots are React-rendered: they change only for the print and are restored afterwards.
  const restore = mark ? markPage(target, mark) : () => {};
  try {
    await ready(target);
  } catch (error) {
    restore();
    printing = false;
    throw error;
  }
  printElement(target, footer, restore);
}

/** Prints a saved page exactly as issued. */
export async function printSnapshot(html: string, footer: string) {
  if (printing) return;
  printing = true;
  const sheet = document.createElement('div');
  sheet.className = 'snapshot-print-sheet';
  sheet.setAttribute('aria-hidden', 'true');
  sheet.innerHTML = DOMPurify.sanitize(html, { ADD_ATTR: ['lang'] });
  const page = sheet.firstElementChild as HTMLElement | null;
  if (!page) { printing = false; throw new Error('The issued page is empty.'); }
  document.body.append(sheet);
  try {
    await ready(page);
  } catch (error) {
    sheet.remove();
    printing = false;
    throw error;
  }
  printElement(page, footer, () => sheet.remove());
}

export function displayDate(date: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date.split('-').reverse().join('.') : date;
}
