import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { bhunakshaLocations, bhunakshaPlot } from './bhunaksha.js';

export const bhunakshaLookup = onCall({
  region: 'asia-south1',
  cors: ['https://revenue.shopodisha.in'],
  maxInstances: 2,
  concurrency: 4,
  timeoutSeconds: 20,
}, async ({ auth, data }) => {
  if (!auth) throw new HttpsError('unauthenticated', 'Sign in to look up a plot.');

  const { action, levels, plot } = data ?? {};
  const codes = typeof levels === 'string' && levels ? levels.split(',') : [];
  const validAction = action === 'locations' ? codes.length <= 4 :
    action === 'plot' && codes.length === 5 && typeof plot === 'string' && plot.length <= 24 && /^\d+(?:\/\d+)*$/.test(plot);
  if (typeof levels !== 'string' || !validAction || codes.some(code => !/^\d{1,8}$/.test(code))) {
    throw new HttpsError('invalid-argument', 'Choose a valid location, sheet and plot number.');
  }

  let result;
  try {
    result = action === 'locations' ? await bhunakshaLocations(codes) : await bhunakshaPlot(codes, plot);
  } catch {
    throw new HttpsError('unavailable', 'BhuNaksha is temporarily unavailable.');
  }
  if (result === null) throw new HttpsError('not-found', 'No matching plot was returned for this sheet.');
  return result;
});
