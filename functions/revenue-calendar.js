import { createHash, randomBytes } from 'node:crypto';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { onRequest } from 'firebase-functions/v2/https';

const riProject = 'osrfoa-b23ae';
const calendarProject = 'odisha-calendar-staging';
const riOrigin = 'https://revenue.shopodisha.in';
const calendarOrigin = 'https://calendar.shopodisha.in';
const ttl = 10 * 60 * 1000;
const riApp = getApps().some(app => app.name === '[DEFAULT]') ? getApp() : initializeApp({ projectId: riProject });
const calendarApp = initializeApp({ projectId: calendarProject }, 'revenue-work-calendar');
const db = getFirestore(riApp, "ai-studio-offlinekhana2cor-e1adc7f0-9beb-4b91-b2bb-2230d315d843");
const date = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : '';
const digest = value => createHash('sha256').update(value).digest('hex');
const calendarLink = uid => db.collection('revenueCalendarLinks').doc(digest(uid));
const riLink = uid => db.collection('revenueCalendarRiLinks').doc(digest(uid));
const requests = db.collection('revenueCalendarLinkRequests');

class RequestError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

async function identity(request, app) {
  const token = request.get('Authorization')?.match(/^Bearer ([^ ]+)$/i)?.[1];
  if (!token) throw new RequestError(401, 'Sign in again to continue.');
  try {
    const account = await getAuth(app).verifyIdToken(token, app === riApp);
    if (account.email_verified !== true) throw new Error('Unverified email');
    return account;
  } catch {
    throw new RequestError(401, 'Sign in with a verified account.');
  }
}

function requestRef(code) {
  if (typeof code !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(code)) throw new RequestError(400, 'Invalid connection request.');
  return requests.doc(digest(code));
}

function activeRequest(snapshot) {
  const data = snapshot.data();
  if (!data || data.expiresAt <= Date.now()) throw new RequestError(410, 'Connection expired. Start again from Odisha Calendar.');
  return data;
}

export function projectRevenueItem(item) {
  if (item.dispatchCancelled || (item.kind !== 'task' && item.kind !== 'grievance')) return null;
  const displayTitle = typeof item.calendarTitle === 'string' ? item.calendarTitle.trim() : '';
  const workDeskTitle = typeof item.title === 'string' ? item.title.trim() : '';
  return {
    kind: item.kind,
    title: (displayTitle || workDeskTitle).slice(0, 100),
    scheduled: date(item.scheduled),
    due: date(item.due),
    completed: date(item.completed),
  };
}

export function projectGForm(entry) {
  const issued = date(entry.reportDate);
  if (!issued || !Number.isSafeInteger(entry.serial) || entry.serial < 1 || !/^\d{4}-\d{2}$/.test(entry.year)) return null;
  return {
    kind: 'task',
    title: `G Form ${entry.serial}/${entry.year}`,
    scheduled: issued,
    due: '',
    completed: issued,
  };
}

export function projectDamageActivity(entry) {
  const completed = date(entry.completedAt);
  if (!completed) return null;
  return {
    kind: 'task',
    title: Number.isSafeInteger(entry.slNo) && entry.slNo > 0 ? `House Damage Verification #${entry.slNo}` : 'House Damage Verification',
    scheduled: completed,
    due: '',
    completed,
  };
}

export const revenueCalendar = onRequest({
  region: 'asia-south1',
  cors: [riOrigin, calendarOrigin],
  maxInstances: 3,
}, async (request, response) => {
  response.set('Cache-Control', 'private, no-store');
  if (request.method !== 'POST') { response.status(405).json({ error: 'Use POST.' }); return; }

  try {
    const { action, code } = request.body ?? {};
    const isRiAction = action === 'review' || action === 'approve' || action === 'disconnect-ri';
    const account = await identity(request, isRiAction ? riApp : calendarApp);
    if (action === 'start') {
      const link = await calendarLink(account.uid).get();
      if (link.exists) throw new RequestError(409, 'Disconnect the existing account first.');
      const value = randomBytes(32).toString('base64url');
      await requestRef(value).create({ calendarUid: account.uid, email: account.email, expiresAt: Date.now() + ttl, expiration: new Date(Date.now() + ttl) });
      response.json({ code: value });
      return;
    }
    if (action === 'review') {
      const item = activeRequest(await requestRef(code).get());
      response.json({ calendarEmail: item.email });
      return;
    }
    if (action === 'approve') {
      const ref = requestRef(code);
      await db.runTransaction(async transaction => {
        const item = activeRequest(await transaction.get(ref));
        const calendar = calendarLink(item.calendarUid);
        const revenue = riLink(account.uid);
        const [calendarCurrent, revenueCurrent] = await transaction.getAll(calendar, revenue);
        if (calendarCurrent.exists || revenueCurrent.exists) throw new RequestError(409, 'One of these accounts already has a link. Disconnect it first.');
        transaction.create(calendar, { calendarUid: item.calendarUid, riUid: account.uid });
        transaction.create(revenue, { calendarUid: item.calendarUid, riUid: account.uid });
        transaction.delete(ref);
      });
      response.json({ linked: true });
      return;
    }
    if (action === 'disconnect' || action === 'disconnect-ri') {
      await db.runTransaction(async transaction => {
        const data = (await transaction.get(isRiAction ? riLink(account.uid) : calendarLink(account.uid))).data();
        if (data) {
          transaction.delete(calendarLink(data.calendarUid));
          transaction.delete(riLink(data.riUid));
        }
      });
      response.json({ linked: false });
      return;
    }
    if (action === 'feed') {
      const ref = calendarLink(account.uid);
      const link = await ref.get();
      if (!link.exists) { response.json({ linked: false }); return; }
      const owner = db.collection('users').doc(link.data().riUid);
      const [rows, years, damage] = await Promise.all([
        owner.collection('workDesk').get(),
        owner.collection('encroachmentYears').get(),
        owner.collection('disaster_records').where('completedAt', '>', '').select('completedAt', 'slNo').get(),
      ]);
      const gForms = await Promise.all(years.docs.filter(year => /^\d{4}-\d{2}$/.test(year.id))
        .map(year => year.ref.collection('entries').get()));
      const current = await ref.get();
      if (!current.exists || !current.updateTime?.isEqual(link.updateTime)) { response.json({ linked: false }); return; }
      response.json({ linked: true, items: [
        ...rows.docs.map(row => projectRevenueItem(row.data())),
        ...damage.docs.map(row => projectDamageActivity(row.data())),
        ...gForms.flatMap(year => year.docs.map(row => projectGForm(row.data()))),
      ].filter(Boolean) });
      return;
    }
    throw new RequestError(400, 'Unknown calendar operation.');
  } catch (error) {
    if (!(error instanceof RequestError)) console.error('Revenue Calendar operation failed', { code: error?.code });
    response.status(error instanceof RequestError ? error.status : 500).json({
      error: error instanceof RequestError ? error.message : 'Revenue Work is temporarily unavailable.',
    });
  }
});
