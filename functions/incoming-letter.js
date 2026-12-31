import { createHash } from 'node:crypto';

/** Raw letter bytes accepted per call (base64 adds a third; callable requests are capped at 10 MB). */
export const MAX_BYTES = 7 * 1024 * 1024;
export const MAX_PAGES = 10;
export const DAILY_LIMIT = 100;
const MIME_TYPES = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);

const PROMPT = `You are reading an official letter received by a Revenue Inspector's office in Odisha, India.
The letter may be in Odia, English, or both. Return JSON only, following the schema.

Read only what is asked below; do not transcribe the letter.
- Read every digit on its own, Odia digits (୦ ୧ ୨ ୩ ୪ ୫ ୬ ୭ ୮ ୯) included; ୨ and ୬, ୧ and ୯, ୩ and ୬ look alike in some fonts.
  Copy numbers, dates and years exactly as printed. Where a word or digit cannot be read with confidence, write [unclear] for it.

Register fields, copied from the letter in its own language (empty string if not stated):
- "sender": the issuing office or officer.
- "reference": the letter / memo number as written.
- "letterDate": the letter's date as YYYY-MM-DD.
- "subject": the subject line.
- "due": the date by which the letter asks for a reply or action, as YYYY-MM-DD; if it gives none but calls a meeting, hearing or
  visit, that date. Do not invent one.
- "summary": two or three short sentences in English describing the letter.
- "language": "or", "en" or "mixed".
- "pages": the number of pages read.
- "unclear": true if any [unclear] was written.
- "category": what kind of matter the letter is about, for filing. Use one of the RI's categories listed below exactly as written
  if one fits; otherwise a new short name of one to three English words (e.g. "Demarcation", "Mutation", "Encroachment").`;

/** The RI's categories, given to Gemini so it reuses them. */
const categoryNote = categories => categories.length
  ? `\n\nThe RI's categories: ${categories.map(name => JSON.stringify(name)).join(', ')}.` : '\n\nThe RI has no categories yet.';

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    sender: { type: 'STRING' }, reference: { type: 'STRING' }, letterDate: { type: 'STRING' }, subject: { type: 'STRING' },
    due: { type: 'STRING' }, summary: { type: 'STRING' }, category: { type: 'STRING' },
    language: { type: 'STRING', enum: ['or', 'en', 'mixed'] }, pages: { type: 'INTEGER' }, unclear: { type: 'BOOLEAN' },
  },
  required: ['sender', 'reference', 'letterDate', 'subject', 'due', 'summary', 'category', 'language', 'pages', 'unclear'],
  propertyOrdering: ['sender', 'reference', 'letterDate', 'subject', 'due', 'summary', 'category', 'language', 'pages', 'unclear'],
};

export class LetterError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

/** The RI's categories sent with a request: at most 60 short names. */
function cleanCategories(value) {
  return Array.isArray(value) ? [...new Set(value.filter(name => typeof name === 'string').map(name => name.replace(/\u0000/g, '').trim().slice(0, 40)).filter(Boolean))].slice(0, 60) : [];
}

/** Checks the request: a received letter as a PDF or photo (base64, within the size limit). */
export function checkRequest(data) {
  const categories = cleanCategories(data?.categories);
  // An older copy of the app may still ask for these: Gemini now reads received letters only.
  if (data?.kind) throw new LetterError('failed-precondition', 'Gemini reads received letters only. Reload the app.');
  const { mimeType, base64 } = data ?? {};
  if (!MIME_TYPES.has(mimeType) || typeof base64 !== 'string' || !base64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
    throw new LetterError('invalid-argument', 'Choose a PDF or a photo of the letter.');
  }
  const bytes = Math.floor(base64.length * 3 / 4);
  if (bytes > MAX_BYTES) throw new LetterError('invalid-argument', 'The letter is too large to read. Use a smaller scan or fewer pages.');
  if (mimeType === 'application/pdf' && !Buffer.from(base64.slice(0, 8), 'base64').toString('latin1').startsWith('%PDF')) {
    throw new LetterError('invalid-argument', 'The chosen file is not a readable PDF.');
  }
  return { mimeType, base64, categories };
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
  const sender = clip(value.sender, 300);
  const subject = clip(value.subject, 500);
  if (!sender && !subject) throw new LetterError('unavailable', 'The details could not be read from this letter. Fill them in by hand.');
  const fields = [sender, subject, value.reference, value.summary].map(part => String(part ?? '')).join(' ');
  return {
    sender, reference: clip(value.reference, 200), letterDate: isoDate(value.letterDate),
    subject, due: isoDate(value.due),
    summary: clip(value.summary, 800), category: clip(value.category, 40), language: ['or', 'en', 'mixed'].includes(value.language) ? value.language : 'mixed',
    pages: Number.isInteger(value.pages) && value.pages > 0 ? Math.min(value.pages, MAX_PAGES) : 1,
    unclear: value.unclear === true || fields.includes('[unclear]'),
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

/**
 * Reads a received letter with the first model; the next one is used only when that one is busy, over its limit or gone.
 * `models` is a list of fixed stable models, so a reading does not change when Google moves its "latest" name.
 */
export async function readLetter({ mimeType, base64, categories = [] }, { models, ...options }) {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const dateNote = `\n\nToday is ${today}. Letters usually come within weeks of their date: if a date you read is more than a year away, look at its digits again (୨ or ୬?) before answering.`;
  const parts = [{ inlineData: { mimeType, data: base64 } }, { text: `${PROMPT}${dateNote}${categoryNote(categories)}` }];
  const until = Date.now() + (options.totalMs ?? 110_000);
  for (const [index, model] of models.entries()) {
    const last = index === models.length - 1;
    const started = Date.now();
    try {
      // (The limit includes the model's own thinking, not only the answer.)
      // A first model that is slow or busy gives way early, so the backup has time to answer.
      const reading = cleanReading(await askGemini(parts, SCHEMA, 8_192, { ...options, model, attempts: last ? 2 : 1, timeoutMs: Math.min(last ? 70_000 : 40_000, until - Date.now()) }));
      console.log('Letter reading: done', { model, seconds: Math.round((Date.now() - started) / 1000) });
      return reading;
    } catch (error) {
      if (!error?.tryNext || last || until - Date.now() < 15_000) throw error;
      console.warn('Letter reading: using the backup model', { model, reason: error.message });
    }
  }
}

/** An error another model may not have. */
const busy = (code, message) => Object.assign(new LetterError(code, message), { tryNext: true });

async function askGemini(parts, schema, maxOutputTokens, { apiKey, model, fetchImpl = fetch, timeoutMs = 70_000, retryDelayMs = 2_000, attempts = 2 }) {
  let response;
  for (let attempt = 0; attempt < attempts; attempt++) {
  try {
    response = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: { responseMimeType: 'application/json', responseSchema: schema, maxOutputTokens,
          // Copying a few fields needs little thinking (medium took over a minute); high resolution for small print.
          thinkingConfig: { thinkingLevel: 'LOW' }, mediaResolution: 'MEDIA_RESOLUTION_HIGH' },
      }),
    });
  } catch (error) {
    if (attempt < attempts - 1 && error?.name !== 'TimeoutError') { await new Promise(resolve => setTimeout(resolve, retryDelayMs)); continue; }
    throw busy('unavailable', error?.name === 'TimeoutError' ? 'Reading the letter took too long. Try again or fill in the details by hand.'
      : 'Gemini could not be reached. Try again or fill in the details by hand.');
  }
  // Gemini is briefly overloaded now and then (500/503/504): try once more.
  if (attempt < attempts - 1 && [500, 503, 504].includes(response.status)) { await new Promise(resolve => setTimeout(resolve, retryDelayMs)); continue; }
  break;
  }
  if (!response.ok) {
    const status = response.status;
    if (status === 402) throw new LetterError('failed-precondition', 'The Gemini key has no free or prepaid quota (its Google project needs billing credits or a no-billing project key). Fill in the details by hand.');
    if (status === 429) throw busy('resource-exhausted', 'Gemini is busy or its free limit is used. Try again later or fill in the details by hand.');
    if (status === 400) throw new LetterError('invalid-argument', 'Gemini could not read this file. Try a clearer scan or fill in the details by hand.');
    throw busy('unavailable', status === 503 || status === 500 || status === 504
      ? 'Gemini is busy right now. Try again in a minute, or fill in the details by hand.'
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
      ? 'The letter is too long to read in one go. Use fewer pages.' : 'Gemini returned an unreadable reply. Try again.');
  }
  return parsed;
}
