// Renders an official report to PDF with headless Chrome, using the same HTML
// and print CSS the officer sees with "Print / Save as PDF" in the app.
// The page may load nothing from the network: only data: URLs are allowed.
import chromium from '@sparticuz/chromium';
import puppeteer from 'puppeteer-core';
import { parseHTML } from 'linkedom';
import { readFileSync } from 'node:fs';

export const MAX_HTML = 8 * 1024 * 1024;
export const MAX_CSS = 2 * 1024 * 1024;
export const MAX_PDF = 6 * 1024 * 1024;

let fontCss;
function fontFaces() {
  if (fontCss) return fontCss;
  const face = (family, file, weight, extra = '') => {
    const data = readFileSync(new URL(`./fonts/${file}`, import.meta.url)).toString('base64');
    const format = file.endsWith('.woff2') ? 'woff2' : 'truetype';
    return `@font-face{font-family:"${family}";src:url(data:font/${format === 'woff2' ? 'woff2' : 'ttf'};base64,${data}) format("${format}");font-weight:${weight};font-style:normal;${extra}}`;
  };
  // The same font files the app uses on screen (src/index.css), so the PDF matches what officers see.
  // The older NotoSansOriya TTF in public/fonts draws some conjuncts (e.g. ର୍ଟି) incorrectly.
  const odiaRange = 'unicode-range:U+0B00-0B7F,U+200C-200D,U+25CC';
  fontCss = [
    face('RI Odia', 'noto-sans-oriya-oriya-400-normal.woff2', '100 500', odiaRange),
    face('RI Odia', 'noto-sans-oriya-oriya-700-normal.woff2', '600 900', odiaRange),
    face('RI Sans', 'NotoSans-Regular.ttf', '100 500'),
    face('RI Sans', 'NotoSans-Bold.ttf', '600 900'),
  ].join('\n');
  return fontCss;
}

/** Removes anything active or external from the report HTML. Images must be data: URLs. */
export function sanitizeReportHtml(html) {
  const { document } = parseHTML(`<!DOCTYPE html><html><body>${html}</body></html>`);
  document.querySelectorAll('script, noscript, iframe, frame, object, embed, link, meta, base, form, input, button, textarea, select, video, audio, source, track, foreignObject')
    .forEach(element => element.remove());
  for (const element of document.querySelectorAll('*')) {
    for (const { name, value } of [...element.attributes]) {
      const attribute = name.toLowerCase();
      if (attribute.startsWith('on') || attribute === 'srcset' || attribute === 'href' || attribute === 'xlink:href' || attribute === 'action'
        || (attribute === 'src' && !/^data:image\/(png|jpe?g|gif|webp|svg\+xml);/i.test(value.trim()))) {
        element.removeAttribute(name);
      }
    }
  }
  return document.body.innerHTML;
}

/** Drops @import and @font-face from the app's CSS; the bundled fonts replace them. */
export function sanitizeReportCss(css) {
  return css.replace(/@import[^;]*;/gi, '').replace(/@font-face\s*\{[^}]*\}/gi, '').replace(/<\/style/gi, '');
}

let browserPromise;
async function getBrowser() {
  if (!browserPromise) {
    browserPromise = (async () => process.env.CHROME_PATH
      // Local tests: an installed Chrome.
      ? puppeteer.launch({ executablePath: process.env.CHROME_PATH, headless: 'shell', args: ['--no-sandbox'] })
      : puppeteer.launch({
        args: puppeteer.defaultArgs({ args: chromium.args, headless: 'shell' }),
        executablePath: await chromium.executablePath(),
        headless: 'shell',
      }))().catch(error => { browserPromise = undefined; throw error; });
  }
  const browser = await browserPromise;
  if (!browser.connected) { browserPromise = undefined; return getBrowser(); }
  return browser;
}

export async function renderReportPdf({ html, css }) {
  const body = sanitizeReportHtml(html);
  const document = `<!DOCTYPE html><html lang="or"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'">
<style>${sanitizeReportCss(css)}</style>
<style>${fontFaces()}</style>
<style>html,body{margin:0;padding:0;background:#fff}</style>
</head><body>${body}</body></html>`;
  const browser = await getBrowser();
  const page = await browser.newPage();
  try {
    await page.setRequestInterception(true);
    page.on('request', request => {
      const url = request.url();
      if (url.startsWith('data:') || url === 'about:blank') request.continue();
      else request.abort('blockedbyclient');
    });
    await page.emulateMediaType('print');
    await page.setContent(document, { waitUntil: 'load', timeout: 30000 });
    const pdf = await page.pdf({
      format: 'A4', printBackground: true, preferCSSPageSize: true,
      margin: { top: '10mm', bottom: '10mm', left: '12mm', right: '12mm' },
      timeout: 40000,
    });
    if (pdf.length > MAX_PDF) throw Object.assign(new Error('The PDF is larger than 6 MB.'), { code: 'too-large' });
    return Buffer.from(pdf);
  } finally {
    await page.close().catch(() => {});
  }
}

export async function closeReportBrowser() {
  const browser = await browserPromise?.catch(() => undefined);
  browserPromise = undefined;
  await browser?.close();
}
