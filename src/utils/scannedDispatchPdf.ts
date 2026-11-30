import { degrees, PDFDocument, rgb, StandardFonts } from 'pdf-lib';

export async function numberScannedLetter(source: ArrayBuffer, number: number) {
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
  const strip = 28;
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

  const label = `Letter No. ${number}`;
  const font = await pdf.embedFont(StandardFonts.HelveticaBold);
  const pageWidth = rotation % 180 ? height : width;
  const size = Math.min(11, (pageWidth * 0.9) / font.widthOfTextAtSize(label, 1));
  const center = (pageWidth - font.widthOfTextAtSize(label, size)) / 2;
  const baseline = (strip - size) / 2 + 2;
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
  return pdf.save();
}
