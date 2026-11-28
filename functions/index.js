import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { bhunakshaLocations, bhunakshaPlot } from './bhunaksha.js';

export const bhunakshaLookup = onCall({
  region: 'asia-south1',
  cors: ['https://revenue.shopodisha.in'],
  maxInstances: 2,
  concurrency: 4,
  timeoutSeconds: 40,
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
  return result;
});
