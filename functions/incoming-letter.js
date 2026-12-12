import { createHash } from 'node:crypto';

/** Raw letter bytes accepted per call (base64 adds a third; callable requests are capped at 10 MB). */
export const MAX_BYTES = 7 * 1024 * 1024;
export const MAX_PAGES = 10;
export const DAILY_LIMIT = 50;
export const MAX_TEXT = 60_000;
const MIME_TYPES = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);

const PROMPT = `You are reading an official letter received by a Revenue Inspector's office in Odisha, India.
The letter may be in Odia, English, or both. Return JSON only, following the schema.

"text": a faithful transcription of the whole letter, page by page, in the original script and language.
- Do not translate, summarise, correct or reorder anything. Keep line breaks and numbering.
- Start each page after the first with a line "--- Page N ---".
- Where a word or number cannot be read with confidence, write [unclear] instead of guessing.
- Write [signature], [seal: <readable text>], [stamp: <readable text>] or [handwritten: <text>] for those marks.
- Write tables row by row, separating cells with " | ".
- Read every digit on its own, Odia digits (୦ ୧ ୨ ୩ ୪ ୫ ୬ ୭ ୮ ୯) included; ୨ and ୬, ୧ and ୯, ୩ and ୬ look alike in some fonts.
  Copy numbers, dates and years exactly as printed. If you are not sure of a digit, write [unclear] for that number.

Register fields, copied from the letter in its own language (empty string if not stated):
- "sender": the issuing office or officer.
- "reference": the letter / memo number as written.
- "letterDate": the letter's date as YYYY-MM-DD.
- "subject": the subject line.
- "due": a reply or action deadline stated in the letter, as YYYY-MM-DD. Do not invent one.
- "nextStep": one short line saying what the letter asks the Revenue Inspector to do.
- "summary": two or three short sentences in English describing the letter.
- "language": "or", "en" or "mixed".
- "pages": the number of pages read.
- "unclear": true if any [unclear] was written.`;

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    sender: { type: 'STRING' }, reference: { type: 'STRING' }, letterDate: { type: 'STRING' }, subject: { type: 'STRING' },
    due: { type: 'STRING' }, nextStep: { type: 'STRING' }, summary: { type: 'STRING' },
    language: { type: 'STRING', enum: ['or', 'en', 'mixed'] }, pages: { type: 'INTEGER' }, unclear: { type: 'BOOLEAN' },
    text: { type: 'STRING' },
  },
  required: ['sender', 'reference', 'letterDate', 'subject', 'due', 'nextStep', 'summary', 'language', 'pages', 'unclear', 'text'],
  propertyOrdering: ['sender', 'reference', 'letterDate', 'subject', 'due', 'nextStep', 'summary', 'language', 'pages', 'unclear', 'text'],
};

export class LetterError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

/** Checks the request: a PDF or photo, as base64, within the size limit. */
export function checkRequest(data) {
  const { mimeType, base64 } = data ?? {};
  if (!MIME_TYPES.has(mimeType) || typeof base64 !== 'string' || !base64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
    throw new LetterError('invalid-argument', 'Choose a PDF or a photo of the letter.');
  }
  const bytes = Math.floor(base64.length * 3 / 4);
  if (bytes > MAX_BYTES) throw new LetterError('invalid-argument', 'The letter is too large to read. Use a smaller scan or fewer pages.');
  if (mimeType === 'application/pdf' && !Buffer.from(base64.slice(0, 8), 'base64').toString('latin1').startsWith('%PDF')) {
    throw new LetterError('invalid-argument', 'The chosen file is not a readable PDF.');
  }
  return { mimeType, base64 };
}

const clip = (value, length) => typeof value === 'string' ? value.replace(/\u0000/g, '').trim().slice(0, length) : '';
const isoDate = value => {
  const text = clip(value, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return '';
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text ? text : '';
};

/** Keeps only the expected fields, with sane lengths and dates. */
export function cleanReading(raw) {
  const value = raw && typeof raw === 'object' ? raw : {};
  const text = clip(value.text, MAX_TEXT);
  if (!text) throw new LetterError('unavailable', 'No text could be read from this letter. Fill in the details by hand.');
  return {
    sender: clip(value.sender, 300), reference: clip(value.reference, 200), letterDate: isoDate(value.letterDate),
    subject: clip(value.subject, 500), due: isoDate(value.due), nextStep: clip(value.nextStep, 300),
    summary: clip(value.summary, 800), language: ['or', 'en', 'mixed'].includes(value.language) ? value.language : 'mixed',
    pages: Number.isInteger(value.pages) && value.pages > 0 ? Math.min(value.pages, MAX_PAGES) : 1,
    unclear: value.unclear === true || text.includes('[unclear]'), text,
  };
}

/** Counts a reading against the user's daily limit (kept where the app cannot write it). */
export async function countReading(db, uid, day) {
  const ref = db.collection('geminiUsage').doc(`${createHash('sha256').update(uid).digest('hex').slice(0, 32)}-${day}`);
  await db.runTransaction(async transaction => {
    const used = (await transaction.get(ref)).get('count') ?? 0;
    if (used >= DAILY_LIMIT) throw new LetterError('resource-exhausted', `Today's limit of ${DAILY_LIMIT} letter readings is used. Fill in the details by hand.`);
    transaction.set(ref, { count: used + 1, day, expireAt: new Date(Date.now() + 3 * 86_400_000) });
  });
}

/** Sends the letter to Gemini and returns its cleaned reading. */
export async function readLetter({ mimeType, base64 }, { apiKey, model, fetchImpl = fetch, timeoutMs = 100_000, retryDelayMs = 2_000 }) {
  let response;
  for (let attempt = 0; attempt < 2; attempt++) {
  try {
    response = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ inlineData: { mimeType, data: base64 } }, { text: PROMPT }] }],
        generationConfig: { responseMimeType: 'application/json', responseSchema: SCHEMA, temperature: 0, maxOutputTokens: 32_768 },
      }),
    });
  } catch (error) {
    if (attempt === 0 && error?.name !== 'TimeoutError') { await new Promise(resolve => setTimeout(resolve, retryDelayMs)); continue; }
    throw new LetterError('unavailable', error?.name === 'TimeoutError' ? 'Reading the letter took too long. Try again or fill in the details by hand.'
      : 'Gemini could not be reached. Try again or fill in the details by hand.');
  }
  // Gemini is briefly overloaded now and then (500/503/504): try once more.
  if (attempt === 0 && [500, 503, 504].includes(response.status)) { await new Promise(resolve => setTimeout(resolve, retryDelayMs)); continue; }
  break;
  }
  if (!response.ok) {
    const status = response.status;
    if (status === 402) throw new LetterError('failed-precondition', 'The Gemini key has no free or prepaid quota (its Google project needs billing credits or a no-billing project key). Fill in the details by hand.');
    if (status === 429) throw new LetterError('resource-exhausted', 'Gemini is busy or its free limit is used. Try again later or fill in the details by hand.');
    if (status === 400) throw new LetterError('invalid-argument', 'Gemini could not read this file. Try a clearer scan or fill in the details by hand.');
    throw new LetterError('unavailable', status === 503 || status === 500 || status === 504
      ? 'Gemini is busy right now. Try "Read again" in a minute, or fill in the details by hand.'
      : `Gemini returned an error (${status}). Try again or fill in the details by hand.`);
  }
  const body = await response.json().catch(() => ({}));
  const candidate = body?.candidates?.[0];
  const json = candidate?.content?.parts?.map(part => part.text ?? '').join('') ?? '';
  if (!json) throw new LetterError('unavailable', candidate?.finishReason === 'SAFETY' || body?.promptFeedback?.blockReason
    ? 'Gemini declined to read this letter. Fill in the details by hand.' : 'Gemini returned no reading. Try again or fill in the details by hand.');
  let parsed;
  try { parsed = JSON.parse(json); } catch {
    throw new LetterError('unavailable', candidate?.finishReason === 'MAX_TOKENS'
      ? 'The letter is too long to transcribe in one go. Use fewer pages.' : 'Gemini returned an unreadable reply. Try again.');
  }
  return cleanReading(parsed);
}
