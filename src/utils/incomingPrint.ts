import { inwardLabel, readIncomingLetter, readIncomingText, type IncomingLetter } from '../services/incomingLetters';
import { dispatchDate } from '../services/dispatchRegister';
import { displayDate, printSnapshot } from './reportSnapshot';

const escape = (value: string) => value.replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`);

/** The saved text of an incoming letter as a printable page, clearly marked as a transcription. */
export function incomingTextPage(row: IncomingLetter, text: string) {
  const line = (label: string, value: string) => value ? `<p><strong>${label}:</strong> ${escape(value)}</p>` : '';
  return `<section class="space-y-2 p-2 text-sm" lang="${/[଀-୿]/.test(text) ? 'or' : 'en'}">
<h1 class="text-base font-bold">Transcribed copy (not the original)</h1>
<p>Machine transcription of a received letter. Check against the paper letter${row.inward ? ` filed as Inward No. ${escape(inwardLabel(row))}` : ''}.</p>
${line('Inward No.', inwardLabel(row))}${line('Received', displayDate(row.received))}${line('From', row.sender)}
${line('Reference', row.reference)}${line('Letter date', displayDate(row.letterDate))}${line('Subject', row.subject)}
<hr />
<div style="white-space:pre-wrap;word-break:break-word">${escape(text) || '<em>No text copy was kept for this letter.</em>'}</div>
</section>`;
}

export async function printIncomingText(uid: string, rowOrId: IncomingLetter | string, text?: string) {
  const row = typeof rowOrId === 'string' ? await readIncomingLetter(uid, rowOrId) : rowOrId;
  if (!row) throw new Error('This incoming letter is unavailable.');
  if (!row.inward && row.file?.url) {
    window.open(row.file.url, '_blank', 'noopener');
    return;
  }
  const body = text ?? await readIncomingText(uid, row.id);
  await printSnapshot(incomingTextPage(row, body),
    `Transcribed copy · Inward No. ${inwardLabel(row) || '—'} · printed ${displayDate(dispatchDate())}`);
}
