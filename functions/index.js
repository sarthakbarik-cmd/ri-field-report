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
/** Fixed stable Gemini models: the second is used only when the first is busy. GEMINI_MODEL in functions/.env replaces the first. */
const geminiModels = () => [process.env.GEMINI_MODEL || 'gemini-3.8-flash', 'gemini-3.6-flash'];

/** Reads a received letter with Gemini: the register fields. Nothing is stored here. */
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
    return await letter.readLetter(request, { apiKey: geminiKey.value(), models: geminiModels() });
  } catch (error) {
    if (error instanceof letter.LetterError) throw new HttpsError(error.code, error.message);
    console.error('Letter reading failed', { uid: auth.uid, reason: error?.message });
    throw new HttpsError('internal', 'The letter could not be read. Fill in the details by hand.');
  }
});

const driveSecret = defineSecret('DRIVE_CLIENT_SECRET');

/** Incoming-letter scans in the RI's Google Drive: connect once, save scans, stop or renew their view links. */
export const driveScans = onCall({
  region: 'asia-south1',
  cors: ['https://revenue.shopodisha.in', 'https://osrfoa-b23ae.web.app'],
  secrets: [driveSecret],
  memory: '512MiB',
  concurrency: 4,
  maxInstances: 2,
  timeoutSeconds: 120,
}, async ({ auth, data }) => {
  if (!auth) throw new HttpsError('unauthenticated', 'Sign in to use Google Drive.');
  const drive = await import('./drive-scans.js');
  const { DRIVE_CLIENT_ID } = await import('./drive-config.js');
  const { usageDb } = await import('./usage-db.js');
  const db = usageDb();
  const context = { uid: auth.uid, data, clientId: DRIVE_CLIENT_ID, clientSecret: driveSecret.value(), db, appDb: db };
  try {
    if (data?.action === 'connect') return await drive.connect({ ...context, code: data.code });
    if (data?.action === 'disconnect') return await drive.disconnect(context);
    if (data?.action === 'save') return await drive.saveScan(context);
    if (data?.action === 'link') return await drive.changeLink(context);
    throw new drive.DriveError('invalid-argument', 'Unknown request.');
  } catch (error) {
    if (error instanceof drive.DriveError) throw new HttpsError(error.code, error.message);
    console.error('Drive request failed', { uid: auth.uid, action: data?.action, reason: error?.message });
    throw new HttpsError('internal', 'Google Drive could not be reached. The scan will be retried.');
  }
});
