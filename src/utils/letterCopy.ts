import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { PDFDocument } from 'pdf-lib';

GlobalWorkerOptions.workerSrc = workerUrl;

/** Kept copies of signed paper letters are shrunk to roughly this size per page. */
export const COPY_PAGE_BYTES = 300 * 1024;
export const COPY_MAX_PAGES = 15;
const A4_WIDTH_PT = 595.28;
const QUALITIES = [0.7, 0.6, 0.5, 0.4, 0.32, 0.25];

type Page = { canvas: HTMLCanvasElement; widthPt: number; heightPt: number };
type Options = { dpi: number; pageBytes: number; maxPages: number };
const COPY: Options = { dpi: 150, pageBytes: COPY_PAGE_BYTES, maxPages: COPY_MAX_PAGES };

function grayscale(canvas: HTMLCanvasElement) {
  const context = canvas.getContext('2d')!;
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  const data = image.data;
  for (let i = 0; i < data.length; i += 4) {
    const y = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
    data[i] = data[i + 1] = data[i + 2] = y;
  }
  context.putImageData(image, 0, 0);
}

function blank(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  return { canvas, context };
}

/** Opens a letter on this device to look at it: nothing is sent. Pages are drawn turned by `rotate` degrees to a width in pixels. */
export async function openLetterFile(file: File) {
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  if (isPdf) {
    const pdf = await getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
    return {
      pages: pdf.numPages,
      async draw(number: number, rotate: number, width: number) {
        const page = await pdf.getPage(number);
        const rotation = (page.rotate + rotate) % 360;
        const viewport = page.getViewport({ scale: width / page.getViewport({ scale: 1, rotation }).width, rotation });
        const { canvas, context } = blank(viewport.width, viewport.height);
        await page.render({ canvas, canvasContext: context, viewport }).promise;
        page.cleanup();
        return canvas;
      },
      close: () => void pdf.destroy(),
    };
  }
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  return {
    pages: 1,
    async draw(_number: number, rotate: number, width: number) {
      const turned = rotate % 180 !== 0;
      const scale = width / (turned ? bitmap.height : bitmap.width);
      const w = bitmap.width * scale;
      const h = bitmap.height * scale;
      const { canvas, context } = blank(turned ? h : w, turned ? w : h);
      context.translate(canvas.width / 2, canvas.height / 2);
      context.rotate(rotate * Math.PI / 180);
      context.drawImage(bitmap, -w / 2, -h / 2, w, h);
      return canvas;
    },
    close: () => bitmap.close(),
  };
}

async function pdfPages(file: File, options: Options, progress?: (message: string) => void): Promise<Page[]> {
  const pdf = await getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
  try {
    if (pdf.numPages > options.maxPages) throw new Error(`Choose a letter of up to ${options.maxPages} pages.`);
    const pages: Page[] = [];
    for (let number = 1; number <= pdf.numPages; number++) {
      progress?.(`Shrinking page ${number} of ${pdf.numPages}…`);
      const page = await pdf.getPage(number);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: options.dpi / 72 });
      const { canvas, context } = blank(viewport.width, viewport.height);
      await page.render({ canvas, canvasContext: context, viewport }).promise;
      grayscale(canvas);
      pages.push({ canvas, widthPt: base.width, heightPt: base.height });
      page.cleanup();
    }
    return pages;
  } finally {
    await pdf.destroy();
  }
}

async function photoPage(file: File, options: Options): Promise<Page> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try {
    // A phone photo is fitted to an A4-wide page at the chosen resolution.
    const widthPx = Math.min(bitmap.width, Math.round(A4_WIDTH_PT / 72 * options.dpi));
    const heightPx = Math.round(bitmap.height * widthPx / bitmap.width);
    const { canvas, context } = blank(widthPx, heightPx);
    context.drawImage(bitmap, 0, 0, widthPx, heightPx);
    grayscale(canvas);
    return { canvas, widthPt: A4_WIDTH_PT, heightPt: A4_WIDTH_PT * heightPx / widthPx };
  } finally {
    bitmap.close();
  }
}

async function jpeg(canvas: HTMLCanvasElement, quality: number) {
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
  if (!blob) throw new Error('This device could not shrink the copy.');
  return new Uint8Array(await blob.arrayBuffer());
}

/** Lowers quality, then resolution, until the page fits the size limit. */
async function shrinkPage(page: Page, limit: number) {
  let canvas = page.canvas;
  for (let attempt = 0; attempt < 3; attempt++) {
    for (const quality of QUALITIES) {
      const bytes = await jpeg(canvas, quality);
      if (bytes.byteLength <= limit) return bytes;
    }
    const smaller = blank(canvas.width * 0.8, canvas.height * 0.8);
    smaller.context.drawImage(canvas, 0, 0, smaller.canvas.width, smaller.canvas.height);
    canvas = smaller.canvas;
  }
  return jpeg(canvas, QUALITIES[QUALITIES.length - 1]);
}

/**
 * Turns a signed paper letter (a scanned PDF or a phone photo) into a small grayscale PDF of about
 * 150 dpi and at most ~300 KB a page. Only this copy is kept; the original file is not stored.
 */
export async function shrinkLetterCopy(file: File, progress?: (message: string) => void, options: Options = COPY) {
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  if (!isPdf && !file.type.startsWith('image/')) throw new Error('Choose a PDF or a photo of the letter.');
  if (!file.size) throw new Error('The chosen file is empty.');
  let pages: Page[];
  try {
    pages = isPdf ? await pdfPages(file, options, progress) : [await photoPage(file, options)];
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Choose')) throw error;
    throw new Error(isPdf ? 'Could not read this PDF. Choose a readable PDF without a password.' : 'Could not read this photo. Choose a JPEG or PNG.');
  }
  const out = await PDFDocument.create();
  for (const [index, page] of pages.entries()) {
    progress?.(`Compressing page ${index + 1} of ${pages.length}…`);
    const image = await out.embedJpg(await shrinkPage(page, options.pageBytes));
    out.addPage([page.widthPt, page.heightPt]).drawImage(image, { x: 0, y: 0, width: page.widthPt, height: page.heightPt });
    page.canvas.width = page.canvas.height = 0;
  }
  return out.save();
}

/** Letters sent for reading: up to 10 pages and 7 MB (the function's limits). */
export const READ_MAX_PAGES = 10;
const READ_MAX_BYTES = 7 * 1024 * 1024;
const READ_TYPES = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);

/**
 * Gets a received letter ready to send for reading. Small files go as they are; larger ones are redrawn at
 * 200 dpi grayscale (about 600 KB a page). Nothing here is stored.
 */
export async function prepareLetterForReading(file: File, progress?: (message: string) => void): Promise<{ blob: Blob; mimeType: string }> {
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  if (!isPdf && !file.type.startsWith('image/')) throw new Error('Choose a PDF or a photo of the letter.');
  if (!file.size) throw new Error('The chosen file is empty.');
  if (isPdf) {
    let pages: number;
    try {
      const pdf = await getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
      pages = pdf.numPages;
      await pdf.destroy();
    } catch {
      throw new Error('Could not read this PDF. Choose a readable PDF without a password.');
    }
    if (pages > READ_MAX_PAGES) throw new Error(`Choose a letter of up to ${READ_MAX_PAGES} pages.`);
    if (file.size <= READ_MAX_BYTES) return { blob: file, mimeType: 'application/pdf' };
  } else if (READ_TYPES.has(file.type) && file.size <= READ_MAX_BYTES) {
    return { blob: file, mimeType: file.type };
  }
  const pdf = await shrinkLetterCopy(file, progress, { dpi: 200, pageBytes: 600 * 1024, maxPages: READ_MAX_PAGES });
  return { blob: new Blob([pdf], { type: 'application/pdf' }), mimeType: 'application/pdf' };
}
