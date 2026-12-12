import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';
import { bhunakshaLocations, bhunakshaPlot } from './bhunaksha.js';

import { verifyPlotRoR } from './ror-lookup.js';

export const bhunakshaLookup = onCall({
  region: 'asia-south1',
  cors: ['https://revenue.shopodisha.in'],
  maxInstances: 2,
  concurrency: 4,
  timeoutSeconds: 55,
}, async ({ auth, data }) => {
  if (!auth) throw new HttpsError('unauthenticated', 'Sign in to look up a plot.');

  const { action, levels, plot } = data ?? {};
  const codes = typeof levels === 'string' && levels ? levels.split(',') : [];
  const validAction = action === 'locations' ? codes.length <= 4 :
    action === 'plot' && [4, 5].includes(codes.length) && typeof plot === 'string' && plot.length <= 24 && /^\d+(?:\/\d+)*$/.test(plot);
  if (typeof levels !== 'string' || !validAction || codes.some(code => !/^\d{1,8}$/.test(code))) {
    throw new HttpsError('invalid-argument', 'Choose a valid location and plot number.');
  }

  let result;
  try {
    result = action === 'locations' ? await bhunakshaLocations(codes) : await bhunakshaPlot(codes, plot);
  } catch (error) {
    console.warn('BhuNaksha upstream lookup failed', { action, reason: error.message });
    throw new HttpsError('unavailable', 'The lookup server could not read the BhuNaksha response. Try again shortly.');
  }
  if (result === null) throw new HttpsError('not-found', 'No matching plot was returned for this village.');
  if (action === 'plot' && data.verifyRoR === true) {
    const { plot, khata, fullArea } = result;
    const particulars = { plot, khata, fullArea };
    try {
      return { ...particulars, rorVerification: await verifyPlotRoR(codes, result, auth.uid, data.refreshRoR === true) };
    } catch (error) {
      console.warn('Bhulekh verification failed', { reason: error.cause?.code ?? error.message });
      return { ...particulars, rorVerification: null };
    }
  }
  return result;
});

export { revenueCalendar } from './revenue-calendar.js';

const geminiKey = defineSecret('GEMINI_API_KEY');
/** Gemini model; set GEMINI_MODEL in functions/.env to pin a specific version. */
const geminiModel = () => process.env.GEMINI_MODEL || 'gemini-flash-latest';

/** Reads a received letter with Gemini: register fields plus a text transcription. Nothing is stored here. */
export const readIncomingLetter = onCall({
  region: 'asia-south1',
  cors: ['https://revenue.shopodisha.in', 'https://osrfoa-b23ae.web.app'],
  secrets: [geminiKey],
  memory: '512MiB',
  concurrency: 4,
  maxInstances: 2,
  timeoutSeconds: 120,
}, async ({ auth, data }) => {
  if (!auth) throw new HttpsError('unauthenticated', 'Sign in to read a letter.');
  const letter = await import('./incoming-letter.js');
  try {
    const request = letter.checkRequest(data);
    const { usageDb } = await import('./usage-db.js');
    const day = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    await letter.countReading(usageDb(), auth.uid, day);
    return await letter.readLetter(request, { apiKey: geminiKey.value(), model: geminiModel() });
  } catch (error) {
    if (error instanceof letter.LetterError) throw new HttpsError(error.code, error.message);
    console.error('Letter reading failed', { uid: auth.uid, reason: error?.message });
    throw new HttpsError('internal', 'The letter could not be read. Fill in the details by hand.');
  }
});

export const renderReportPdf = onCall({
  region: 'asia-south1',
  cors: ['https://revenue.shopodisha.in', 'https://osrfoa-b23ae.web.app'],
  memory: '2GiB',
  cpu: 1,
  concurrency: 2,
  maxInstances: 3,
  timeoutSeconds: 60,
}, async ({ auth, data }) => {
  if (!auth) throw new HttpsError('unauthenticated', 'Sign in to prepare the report PDF.');
  const { html, css } = data ?? {};
  const { MAX_HTML, MAX_CSS, renderReportPdf: render } = await import('./report-pdf.js');
  if (typeof html !== 'string' || !html.trim() || html.length > MAX_HTML || typeof css !== 'string' || css.length > MAX_CSS) {
    throw new HttpsError('invalid-argument', 'The report is empty or too large to prepare as a PDF.');
  }
  try {
    const pdf = await render({ html, css });
    return { pdf: pdf.toString('base64') };
  } catch (error) {
    if (error.code === 'too-large') throw new HttpsError('failed-precondition', 'The report PDF is larger than 6 MB.');
    console.error('Report PDF rendering failed', { uid: auth.uid, reason: error.message });
    throw new HttpsError('internal', 'The report PDF could not be prepared. Try again.');
  }
});
