import { createHash } from 'node:crypto';

/** Raw letter bytes accepted per call (base64 adds a third; callable requests are capped at 10 MB). */
export const MAX_BYTES = 7 * 1024 * 1024;
export const MAX_PAGES = 10;
export const DAILY_LIMIT = 100;
/** Pasted letter text accepted for reading an outgoing letter or suggesting a format's blanks. */
export const MAX_PASTED = 40_000;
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
- "due": a reply or action deadline stated in the letter, as YYYY-MM-DD. Do not invent one.
- "summary": two or three short sentences in English describing the letter.
- "language": "or", "en" or "mixed".
- "pages": the number of pages read.
- "unclear": true if any [unclear] was written.
- "events": each meeting, hearing, visit or report date the letter fixes (not the letter's own date), at most 10:
  "date" as YYYY-MM-DD, "time" as HH:MM (24-hour) or empty, "kind" "event" for a meeting/hearing/visit or "reminder" for something
  due, "title" a short name in the letter's language (e.g. "Hearing", "ଶୁଣାଣି"), "place" where, or empty. Empty list if none.
- "category": what kind of matter the letter is about, for filing. Use one of the RI's categories listed below exactly as written
  if one fits; otherwise a new short name of one to three English words (e.g. "Demarcation", "Mutation", "Encroachment").`;

/** The RI's categories, given to Gemini so it reuses them. */
const categoryNote = categories => categories.length
  ? `\n\nThe RI's categories: ${categories.map(name => JSON.stringify(name)).join(', ')}.` : '\n\nThe RI has no categories yet.';

const OUTGOING_PROMPT = `You are reading a letter written by a Revenue Inspector's office in Odisha, India, to be sent out.
The letter may be in Odia, English, or both. Return JSON only, following the schema. Copy text exactly as written; do not translate.
- "recipient": who the letter is addressed to, from the "To" / "ପ୍ରତି" block, one line per line as written (without "To," itself).
- "subject": the subject line, without its label ("Sub:", "ବିଷୟ:").
- "reference": the letter it refers to or answers ("Ref:", "ସୂତ୍ର:"), without the label; empty string if none.
- "category": what kind of matter the letter is about, for filing. Use one of the RI's categories listed below exactly as written
  if one fits; otherwise a new short name of one to three English words.
- "language": "or", "en" or "mixed".
Empty string for anything not in the letter. Do not invent anything.`;

const FORMAT_PROMPT = `A Revenue Inspector in Odisha, India, wants to reuse this letter as a format: the same letter again for another case.
Find the words and phrases that would change from case to case (names, father's or husband's names, villages, khata and plot
numbers, areas, kisam, dates, times, letter numbers and references, police station, amounts) and list each once in "blanks".
- "text": copied exactly as it appears in the letter (same script, spelling and digits), short: just the changing words.
- "label": a clear name for the blank in the letter's own language (e.g. "Applicant", "Father's name", "Khata No.", "ଆବେଦକ").
- "kind": "date" for a date, "time" for a time, otherwise "text".
Leave out the issuing office, the officer's designation, the letter's own number and date line, greetings and fixed wording.`;

const OUTGOING_SCHEMA = {
  type: 'OBJECT',
  properties: { recipient: { type: 'STRING' }, subject: { type: 'STRING' }, reference: { type: 'STRING' }, category: { type: 'STRING' },
    language: { type: 'STRING', enum: ['or', 'en', 'mixed'] } },
  required: ['recipient', 'subject', 'reference', 'category', 'language'],
  propertyOrdering: ['recipient', 'subject', 'reference', 'category', 'language'],
};
const FORMAT_SCHEMA = {
  type: 'OBJECT',
  properties: { blanks: { type: 'ARRAY', items: { type: 'OBJECT', properties: { text: { type: 'STRING' }, label: { type: 'STRING' },
    kind: { type: 'STRING', enum: ['text', 'date', 'time'] } }, required: ['text', 'label', 'kind'], propertyOrdering: ['text', 'label', 'kind'] } } },
  required: ['blanks'],
};

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    sender: { type: 'STRING' }, reference: { type: 'STRING' }, letterDate: { type: 'STRING' }, subject: { type: 'STRING' },
    due: { type: 'STRING' }, summary: { type: 'STRING' }, category: { type: 'STRING' },
    language: { type: 'STRING', enum: ['or', 'en', 'mixed'] }, pages: { type: 'INTEGER' }, unclear: { type: 'BOOLEAN' },
    events: { type: 'ARRAY', items: { type: 'OBJECT', properties: { date: { type: 'STRING' }, time: { type: 'STRING' },
      kind: { type: 'STRING', enum: ['event', 'reminder'] }, title: { type: 'STRING' }, place: { type: 'STRING' } },
      required: ['date', 'time', 'kind', 'title', 'place'] } },
  },
  required: ['sender', 'reference', 'letterDate', 'subject', 'due', 'summary', 'category', 'language', 'pages', 'unclear', 'events'],
  propertyOrdering: ['sender', 'reference', 'letterDate', 'subject', 'due', 'summary', 'category', 'language', 'pages', 'unclear', 'events'],
};

export class LetterError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

/** The RI's categories sent with a request: at most 60 short names. */
function cleanCategories(value) {
  return Array.isArray(value) ? [...new Set(value.filter(name => typeof name === 'string').map(name => name.replace(/\u0000/g, '').trim().slice(0, 40)).filter(Boolean))].slice(0, 60) : [];
}

/**
 * Checks the request: a received letter as a PDF or photo (base64, within the size limit), or the text of a letter
 * the RI pasted, to read an outgoing letter ("outgoing") or to suggest a format's blanks ("format").
 */
export function checkRequest(data) {
  const categories = cleanCategories(data?.categories);
  if (data?.kind === 'outgoing' || data?.kind === 'format') {
    const text = typeof data.text === 'string' ? data.text.replace(/\u0000/g, '').trim() : '';
    if (text.length < 20) throw new LetterError('invalid-argument', 'There is no letter text to read.');
    if (text.length > MAX_PASTED) throw new LetterError('invalid-argument', 'The letter is too long to read.');
    return { kind: data.kind, text, categories };
  }
  const { mimeType, base64 } = data ?? {};
  if (!MIME_TYPES.has(mimeType) || typeof base64 !== 'string' || !base64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
    throw new LetterError('invalid-argument', 'Choose a PDF or a photo of the letter.');
  }
  const bytes = Math.floor(base64.length * 3 / 4);
  if (bytes > MAX_BYTES) throw new LetterError('invalid-argument', 'The letter is too large to read. Use a smaller scan or fewer pages.');
  if (mimeType === 'application/pdf' && !Buffer.from(base64.slice(0, 8), 'base64').toString('latin1').startsWith('%PDF')) {
    throw new LetterError('invalid-argument', 'The chosen file is not a readable PDF.');
  }
  return { kind: 'incoming', mimeType, base64, categories };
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
  const events = (Array.isArray(value.events) ? value.events : []).flatMap(item => {
    const date = isoDate(item?.date);
    if (!date) return [];
    const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(clip(item?.time, 5)) ? clip(item.time, 5) : '';
    return [{ date, time, kind: item?.kind === 'reminder' ? 'reminder' : 'event', title: clip(item?.title, 100), place: clip(item?.place, 100) }];
  }).slice(0, 10);
  const fields = [sender, subject, value.reference, value.summary].map(part => String(part ?? '')).join(' ');
  return {
    sender, reference: clip(value.reference, 200), letterDate: isoDate(value.letterDate),
    subject, due: isoDate(value.due),
    summary: clip(value.summary, 800), category: clip(value.category, 40), language: ['or', 'en', 'mixed'].includes(value.language) ? value.language : 'mixed',
    pages: Number.isInteger(value.pages) && value.pages > 0 ? Math.min(value.pages, MAX_PAGES) : 1,
    unclear: value.unclear === true || fields.includes('[unclear]'), events,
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

/** What Gemini read from an outgoing letter's text: register fields only. */
export function cleanOutgoing(raw) {
  const value = raw && typeof raw === 'object' ? raw : {};
  return {
    recipient: clip(value.recipient, 400), subject: clip(value.subject, 500), reference: clip(value.reference, 300), category: clip(value.category, 40),
    language: ['or', 'en', 'mixed'].includes(value.language) ? value.language : 'mixed',
  };
}

/** Suggested blanks: only words that are really in the letter, each once. */
export function cleanBlanks(raw, text) {
  const seen = new Set();
  const blanks = [];
  for (const item of Array.isArray(raw?.blanks) ? raw.blanks : []) {
    const words = clip(item?.text, 200);
    if (!words || seen.has(words) || !text.includes(words)) continue;
    seen.add(words);
    blanks.push({ text: words, label: clip(item?.label, 40) || 'Blank', kind: ['date', 'time'].includes(item?.kind) ? item.kind : 'text' });
    if (blanks.length >= 40) break;
  }
  return { blanks };
}

/** Reads a request with Gemini: a received letter, an outgoing letter's text, or a format's blanks. */
export async function readLetter(request, options) {
  const { kind = 'incoming', categories = [] } = request;
  if (kind === 'outgoing') {
    return cleanOutgoing(await askGemini([{ text: `${OUTGOING_PROMPT}${categoryNote(categories)}\n\nThe letter:\n${request.text}` }], OUTGOING_SCHEMA, 2_048, options));
  }
  if (kind === 'format') {
    return cleanBlanks(await askGemini([{ text: `${FORMAT_PROMPT}\n\nThe letter:\n${request.text}` }], FORMAT_SCHEMA, 4_096, options), request.text);
  }
  return cleanReading(await askGemini([{ inlineData: { mimeType: request.mimeType, data: request.base64 } }, { text: `${PROMPT}${categoryNote(categories)}` }],
    SCHEMA, 4_096, options));
}

async function askGemini(parts, schema, maxOutputTokens, { apiKey, model, fetchImpl = fetch, timeoutMs = 100_000, retryDelayMs = 2_000 }) {
  let response;
  for (let attempt = 0; attempt < 2; attempt++) {
  try {
    response = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: { responseMimeType: 'application/json', responseSchema: schema, temperature: 0, maxOutputTokens },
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
  return parsed;
}
