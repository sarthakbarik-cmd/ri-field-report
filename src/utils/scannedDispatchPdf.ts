import { degrees, PDFDocument, rgb, StandardFonts } from 'pdf-lib';

import type { ScanPlacement } from '../services/dispatchRegister';

export async function numberScannedLetter(source: ArrayBuffer, number: number, date?: string, placement: ScanPlacement = 'center', caption = '') {
  const pdf = await PDFDocument.load(source, { updateMetadata: false }).catch(() => {
    throw new Error('Choose a readable PDF without password protection.');
  });
  const page = pdf.getPages()[0];
  if (!page) throw new Error('The scanned PDF has no pages.');

  // Extend the first page at its displayed top so the number cannot cover the scan.
  const crop = page.getCropBox();
  const media = page.getMediaBox();
  const { x, y, width, height } = crop;
  const rotation = ((page.getRotation().angle % 360) + 360) % 360;
  if (rotation !== 0 && rotation !== 90 && rotation !== 180 && rotation !== 270) {
    throw new Error('The first page has an unsupported rotation.');
  }
  const strip = caption.trim() ? 47 : 28;
  const expanded = {
    x: rotation === 90 ? x - strip : x,
    y: rotation === 180 ? y - strip : y,
    width: width + (rotation % 180 ? strip : 0),
    height: height + (rotation % 180 ? 0 : strip),
  };
  const left = Math.min(media.x, expanded.x);
  const bottom = Math.min(media.y, expanded.y);
  page.setMediaBox(left, bottom,
    Math.max(media.x + media.width, expanded.x + expanded.width) - left,
    Math.max(media.y + media.height, expanded.y + expanded.height) - bottom);
  page.setCropBox(expanded.x, expanded.y, expanded.width, expanded.height);

  const label = `Letter No. ${number || '-'}${date ? '     Date: ' + date.split('-').reverse().join('.') : ''}`;
  const font = await pdf.embedFont(StandardFonts.HelveticaBold);
  const pageWidth = rotation % 180 ? height : width;
  const size = Math.min(11, (pageWidth * 0.9) / font.widthOfTextAtSize(label, 1));
  const free = pageWidth - font.widthOfTextAtSize(label, size);
  const center = placement === 'left' ? free * 0.1 : placement === 'right' ? free * 0.9 : free / 2;
  const baseline = strip - 17;
  const top = {
    0: { x, y: y + height, dx: 1, dy: 0 },
    90: { x, y, dx: 0, dy: 1 },
    180: { x: x + width, y, dx: -1, dy: 0 },
    270: { x: x + width, y: y + height, dx: 0, dy: -1 },
  }[rotation];
  page.drawRectangle({ x: top.x, y: top.y, width: pageWidth, height: strip,
    rotate: degrees(rotation), color: rgb(1, 1, 1) });
  page.drawText(label, { x: top.x + center * top.dx - baseline * top.dy,
    y: top.y + center * top.dy + baseline * top.dx, size, font, rotate: degrees(rotation) });
  if (caption.trim()) {
    await document.fonts.ready;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(320, Math.ceil(pageWidth * 2));
    canvas.height = 40;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Could not render the scan caption.');
    context.font = '22px "Noto Sans Oriya", sans-serif';
    context.textAlign = placement;
    context.fillStyle = '#17242c';
    const anchor = placement === 'left' ? canvas.width * 0.05 : placement === 'right' ? canvas.width * 0.95 : canvas.width / 2;
    context.fillText(caption.trim(), anchor, 29, canvas.width * 0.9);
    const image = await pdf.embedPng(canvas.toDataURL('image/png'));
    page.drawImage(image, { x: top.x - 3 * top.dy, y: top.y + 3 * top.dx, width: pageWidth, height: 20, rotate: degrees(rotation) });
  }
  return pdf.save();
}

export async function replaceScannedPage(source: File, replacement: File, pageNumber: number) {
  const pdf = await PDFDocument.load(await source.arrayBuffer());
  const newPage = await PDFDocument.load(await replacement.arrayBuffer());
  if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > pdf.getPageCount()) {
    throw new Error('Choose a page number in the current scan.');
  }
  if (newPage.getPageCount() !== 1) throw new Error('Upload a single-page PDF for the replacement.');
  const [page] = await pdf.copyPages(newPage, [0]);
  pdf.removePage(pageNumber - 1);
  pdf.insertPage(pageNumber - 1, page);
  return new File([await pdf.save()], source.name, { type: 'application/pdf' });
}
