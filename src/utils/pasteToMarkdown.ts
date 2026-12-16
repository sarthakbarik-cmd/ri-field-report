import type { ClipboardEvent } from 'react';

/**
 * Turns what was copied from Word, Google Docs, a chat assistant, a web page or a spreadsheet into
 * letter text that keeps its tables (as | cell | rows), bold, lists and headings.
 * Returns undefined for a plain-text copy, which then pastes as usual.
 */
export function clipboardToMarkdown(data: DataTransfer | null): string | undefined {
  if (!data) return undefined;
  const html = data.getData('text/html');
  if (html && /<(?:table|b|strong|li|h[1-6])[\s>]|font-weight\s*:\s*(?:bold|[6-9]00)/iu.test(html)) {
    const converted = htmlToMarkdown(html);
    if (converted.trim()) return converted;
  }
  return tsvToMarkdown(data.getData('text/plain'));
}

const skipped = new Set(['STYLE', 'SCRIPT', 'HEAD', 'TITLE', 'META', 'LINK', 'XML', 'TEMPLATE']);
const blockTags = new Set(['P', 'DIV', 'SECTION', 'ARTICLE', 'BLOCKQUOTE', 'PRE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
  'UL', 'OL', 'LI', 'TABLE', 'TR', 'TBODY', 'THEAD', 'TFOOT', 'HEADER', 'FOOTER', 'MAIN', 'CENTER', 'ADDRESS', 'BODY', 'HTML']);

function isBold(element: Element) {
  const weight = (element as HTMLElement).style?.fontWeight;
  if (weight) return weight === 'bold' || weight === 'bolder' || Number(weight) >= 600;
  // Google Docs wraps the whole copy in <b style="font-weight:normal">: handled above.
  return element.tagName === 'B' || element.tagName === 'STRONG';
}

/** Bold markers go round each line, so a bold run with a line break stays readable. */
function wrapBold(text: string) {
  return text.split('\n').map(line => {
    const core = line.trim();
    if (!core) return line;
    const start = line.indexOf(core);
    return `${line.slice(0, start)}**${core}**${line.slice(start + core.length)}`;
  }).join('\n');
}

/** Text of an inline run: whitespace collapsed as a browser shows it, <br> kept as a line break. */
function inline(node: Node, bold: boolean, keepBold = true): string {
  if (node.nodeType === Node.TEXT_NODE) return (node.textContent ?? '').replace(/[\s ]+/gu, ' ');
  if (node.nodeType !== Node.ELEMENT_NODE) return '';
  const element = node as Element;
  if (skipped.has(element.tagName.toUpperCase())) return '';
  if (element.tagName === 'BR') return '\n';
  const nowBold = keepBold && !bold && isBold(element);
  let text = Array.from(element.childNodes).map(child => inline(child, bold || nowBold, keepBold)).join('');
  if (blockTags.has(element.tagName)) text = `\n${text}\n`;
  return nowBold && text.trim() ? wrapBold(text) : text;
}

function lines(text: string) {
  return text.split('\n').map(line => line.replace(/ {2,}/gu, ' ').trim());
}

function table(element: HTMLTableElement): string[] {
  const rows = Array.from(element.rows).map(row => Array.from(row.cells).flatMap(cell => {
    const text = lines(inline(cell, false, false)).filter(Boolean).join(' ').replace(/\|/gu, '/');
    // A merged cell becomes one cell with blanks after it.
    return [text, ...Array.from({ length: Math.max(0, cell.colSpan - 1) }, () => '')];
  })).filter(row => row.some(cell => cell));
  if (!rows.length) return [];
  const width = Math.max(...rows.map(row => row.length));
  const line = (row: string[]) => `| ${Array.from({ length: width }, (_, index) => row[index] || ' ').join(' | ')} |`;
  return ['', line(rows[0]), `|${' --- |'.repeat(width)}`, ...rows.slice(1).map(line), ''];
}

function blocks(element: Element, out: string[]) {
  for (const child of Array.from(element.childNodes)) {
    if (child.nodeType === Node.ELEMENT_NODE) {
      const node = child as Element;
      const tag = node.tagName;
      if (skipped.has(tag.toUpperCase())) continue;
      if (tag === 'TABLE') { out.push(...table(node as HTMLTableElement)); continue; }
      if (tag === 'UL' || tag === 'OL') {
        let number = Number(node.getAttribute('start')) || 1;
        for (const item of Array.from(node.children).filter(item => item.tagName === 'LI')) {
          const text = lines(inline(item, false)).filter(Boolean).join(' ');
          if (text) out.push(tag === 'OL' ? `${number++}. ${text}` : `- ${text}`);
        }
        continue;
      }
      if (/^H[1-6]$/u.test(tag)) {
        const text = lines(inline(node, true)).filter(Boolean).join(' ');
        if (text) out.push(wrapBold(text));
        continue;
      }
      // A wrapper round whole paragraphs (Google Docs puts everything in one <b>) is opened up.
      if (!blockTags.has(tag) && node.querySelector('p, div, table, ul, ol, h1, h2, h3, h4, h5, h6, li')) { blocks(node, out); continue; }
      // A block with tables or lists inside is opened up; any other block is one paragraph.
      if (blockTags.has(tag) && node.querySelector('table, ul, ol, h1, h2, h3, h4, h5, h6')) { blocks(node, out); continue; }
      if (blockTags.has(tag)) {
        // An empty paragraph (as Word and Docs use for spacing) stays as an empty line.
        const content = lines(inline(node, false)).filter(Boolean);
        out.push(...(content.length ? content : ['']));
        continue;
      }
    }
    // Loose inline content between blocks.
    const text = inline(child, false);
    if (text.trim()) out.push(...lines(text).filter(Boolean));
  }
}

export function htmlToMarkdown(html: string) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const out: string[] = [];
  blocks(doc.body, out);
  // At most one empty line in a row, none at the ends.
  return out.join('\n').replace(/\n{3,}/gu, '\n\n').trim();
}

/** Cells copied from Excel or Google Sheets (tab-separated rows) become a table. */
export function tsvToMarkdown(text: string): string | undefined {
  const rows = text.replace(/\r/gu, '').replace(/\n+$/u, '').split('\n');
  if (rows.length < 2 || !rows.every(row => row.includes('\t'))) return undefined;
  const cells = rows.map(row => row.split('\t').map(cell => cell.trim().replace(/\|/gu, '/')));
  const width = Math.max(...cells.map(row => row.length));
  const line = (row: string[]) => `| ${Array.from({ length: width }, (_, index) => row[index] || ' ').join(' | ')} |`;
  return ['', line(cells[0]), `|${' --- |'.repeat(width)}`, ...cells.slice(1).map(line), ''].join('\n');
}

/** Pastes converted text at the cursor (keeping Undo working); returns false for a plain paste. */
export function pasteKeepingTables(event: ClipboardEvent<HTMLTextAreaElement>) {
  let text = clipboardToMarkdown(event.clipboardData);
  if (text === undefined) return false;
  event.preventDefault();
  const box = event.currentTarget;
  // A table needs its own lines: an empty line before and after it, or the letter's next line joins the table.
  const before = box.value.slice(0, box.selectionStart);
  const after = box.value.slice(box.selectionEnd);
  if (text.startsWith('\n|') && before && !before.endsWith('\n')) text = '\n' + text;
  if (/\|\n?$/u.test(text) && after && !after.startsWith('\n')) text = text.replace(/\n?$/u, '\n\n');
  box.focus();
  if (!document.execCommand('insertText', false, text)) {
    // Fallback: set the value the way React notices.
    const value = box.value.slice(0, box.selectionStart) + text + box.value.slice(box.selectionEnd);
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(box, value);
    box.dispatchEvent(new Event('input', { bubbles: true }));
  }
  return true;
}
