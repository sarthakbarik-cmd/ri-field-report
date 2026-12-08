import { PDFDocument } from 'pdf-lib';

export async function signArchivedDispatch(pdf: Blob, signature: string) {
  const document = await PDFDocument.load(await pdf.arrayBuffer());
  const image = /^data:image\/png/i.test(signature) ? await document.embedPng(signature) : await document.embedJpg(signature);
  const pages = document.getPages();
  const page = pages[pages.length - 1];
  const size = image.scaleToFit(105, 17);
  page.drawImage(image, { ...size, x: page.getWidth() - size.width - 34, y: 9 });
  return document.save();
}
