// District codes and labels from the public RoRView.aspx dropdown.
export const districts = [
  ['14', 'ଅନୁଗୋଳ'], ['3', 'କଟକ'], ['10', 'କନ୍ଧମାଳ'], ['6', 'କଳାହାଣ୍ଡି'],
  ['7', 'କେନ୍ଦୁଝର'], ['19', 'କେନ୍ଦ୍ରାପଡ଼ା'], ['8', 'କୋରାପୁଟ'], ['20', 'ଖୋର୍ଦ୍ଧା'],
  ['5', 'ଗଂଜାମ'], ['24', 'ଗଜପତି'], ['17', 'ଜଗତସିଂହପୁର'], ['30', 'ଝାରସୁଗୁଡ଼ା'],
  ['4', 'ଢ଼େଙ୍କାନାଳ'], ['29', 'ଦେବଗଡ଼'], ['21', 'ନୂଆପଡ଼ା'], ['26', 'ନବରଂଗପୁର'],
  ['22', 'ନୟାଗଡ଼'], ['11', 'ପୁରୀ'], ['15', 'ବରଗଡ଼'], ['2', 'ବଲାଙ୍ଗିର'],
  ['1', 'ବାଲେଶ୍ଵର'], ['28', 'ବୌଦ୍ଧ'], ['16', 'ଭଦ୍ରକ'], ['9', 'ମୟୂରଭଞ୍ଜ'],
  ['25', 'ମାଲକାନଗିରି'], ['18', 'ଯାଜପୁର'], ['27', 'ରାୟଗଡ଼ା'], ['13', 'ସୁନ୍ଦରଗଡ଼'],
  ['23', 'ସୁବର୍ଣ୍ଣପୁର'], ['12', 'ସମ୍ବଲପୁର'],
];

export async function fetchBhulekhLocations(dCode, tCode, signal, request = fetch) {
  const operation = tCode ? 'VillagesUnicode' : 'TahasilsUnicode';
  const query = new URLSearchParams(tCode ? { dCode, tCode } : { dCode });
  const response = await request(`https://bhulekh.ori.nic.in/bhulekhservice.asmx/${operation}?${query}`, {
    credentials: 'omit',
    signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
  });
  if (!response.ok) throw new Error(`Bhulekh returned HTTP ${response.status}.`);
  const xml = new DOMParser().parseFromString(await response.text(), 'application/xml');
  const options = Array.from(xml.querySelectorAll('NewDataSet > Table'), row => [
    row.querySelector('code')?.textContent.trim(),
    row.querySelector('oname')?.textContent.trim(),
  ]).filter(([code, label]) => /^\d+$/.test(code ?? '') && label);
  if (!options.length) throw new Error('Bhulekh returned no location options.');
  return options;
}


export async function fetchBhulekhKhatas(dCode, tCode, vCode, signal) {
  const query = new URLSearchParams({ dCode, tCode, vCode });
  const response = await fetch(`https://bhulekh.ori.nic.in/bhulekhservice.asmx/KhatiyanUnicode?${query}`, {
    credentials: 'omit',
    signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
  });
  if (!response.ok) throw new Error(`Bhulekh returned HTTP ${response.status}.`);
  const xml = new DOMParser().parseFromString(await response.text(), 'application/xml');
  if (xml.querySelector('parsererror') || !xml.querySelector('DataSet')) throw new Error('Bhulekh returned an unreadable khata list.');
  const khatas = Array.from(xml.querySelectorAll('NewDataSet > Table > okhata_no'), row =>
    row.textContent.trim().replace(/[୦-୯]/g, digit => String(digit.charCodeAt(0) - 0x0b66)));
  return [...new Set(khatas.filter(number => /^\d+(?:\/\d+)*$/.test(number)))].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
}
