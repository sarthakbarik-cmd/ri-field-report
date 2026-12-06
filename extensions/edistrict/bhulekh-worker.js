// Only explicit lookup requests from the eDistrict detail page are accepted.
const origin = 'https://bhulekh.ori.nic.in';
const operations = {
  '/ViewRoR.aspx': ['DistCode', 'TehCode', 'VillCode', 'KhataNo', 'type'],
  '/bhulekhservice.asmx/TahasilsUnicode': ['dCode'],
  '/bhulekhservice.asmx/VillagesUnicode': ['dCode', 'tCode'],
};

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message?.kind !== 'edistrict-bhulekh' || typeof message.url !== 'string') return;
  if (!sender.url || new URL(sender.url).origin !== 'https://edistrict.odisha.gov.in'
    || new URL(sender.url).pathname !== '/viewCitizenApplication.do') return;
  let url;
  try { url = new URL(message.url); } catch { return; }
  const expected = operations[url.pathname];
  if (url.origin !== origin || !Array.isArray(expected) || url.username || url.password || url.hash
    || url.searchParams.size !== expected.length
    || !expected.every(key => {
      const value = url.searchParams.get(key) ?? '';
      if (key === 'type') return value === 'front' || value === 'back';
      return (key === 'KhataNo' ? /^\d+(?:\/\d+)*$/ : /^\d+$/).test(value) && value.length <= 24;
    })) return;

  fetch(url, { credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(15000) })
    .then(async response => reply({ status: response.status, body: await response.text() }))
    .catch(() => reply({ error: 'Bhulekh could not be reached. Try again or use manual RoR evidence.' }));
  return true;
});
