import { readBhulekhTenants } from '../../src/utils/bhulekhCorrection';
import { normalizeCertificateName } from '../../src/utils/certificateForwarding';
import { useEffect, useState } from 'react';
import type { KhataSelection } from '../../src/components/modules/BhulekhKhataLookup';
import { districts, fetchBhulekhLocations } from '../../src/utils/bhulekhLocations.js';
import { bhulekhRoRSource, fetchBrowserRoR, normalizeNumber } from '../../src/utils/bhulekhRor.js';
import type { parseCertificateApplication } from '../../src/utils/certificateForwarding';

declare const chrome: { runtime: { sendMessage(message: { kind: string; url: string }): Promise<{ status: number; body: string; error?: string }> } };

const request: typeof fetch = async (url, options) => {
  options?.signal?.throwIfAborted();
  const reply = await chrome.runtime.sendMessage({ kind: 'edistrict-bhulekh', url: String(url) });
  options?.signal?.throwIfAborted();
  if (!reply || reply.error) throw new Error(reply?.error || 'Bhulekh lookup is unavailable.');
  return new Response(reply.body, { status: reply.status });
};

function LocationSelect({ label, value, options, onChange }: {
  label: string; value: string; options: string[][]; onChange(value: string): void;
}) {
  return <label>{label}<select value={value} onChange={event => onChange(event.target.value)}>
    <option value="">Select</option>
    {options.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
  </select></label>;
}

export type ConnectedJurisdiction = {
  riCircle: string;
  district: string;
  tahasil: string;
  jurisdiction: { districtCode: string; tahasilCode: string; villages: { code: string; name: string }[] };
};

function locationKey(value: string) {
  return normalizeCertificateName(value).replace(/^(keonjhar|କେନ୍ଦୁଝର)$/, 'kendujhar').replace(/^ଚମ୍ପୁଆ$/, 'champua');
}

function compareNames(left: string, right: string) {
  const a = normalizeCertificateName(left);
  const b = normalizeCertificateName(right);
  if (!a || !b) return 0;
  if (a === b) return 2;
  const shorter = a.split(' ');
  const longer = b.split(' ');
  const [small, large] = shorter.length < longer.length ? [shorter, longer] : [longer, shorter];
  return small.length >= 2 && small.length < large.length && small[0] === large[0]
    && small.at(-1) === large.at(-1) && small.every(word => large.includes(word)) ? 1 : 0;
}

async function lookupKhata(district: string, tahasil: string, villageCode: string, villageName: string, khata: string, signal: AbortSignal) {
  const url = bhulekhRoRSource([district, tahasil, '', villageCode], khata);
  const result = await fetchBrowserRoR(url, signal, true, request);
  if (result.khata !== khata || !result.recordedTenantsText) throw new Error('The returned RoR did not confirm this khata and its recorded tenants.');
  return { village: villageName, khata, recordedTenantsText: result.recordedTenantsText, area: '' };
}

export function AutomaticBhulekhLookup({ application, apply, profile, birthVerification }: {
  application: ReturnType<typeof parseCertificateApplication>;
  apply: (record: KhataSelection, selectedTenant?: string) => void;
  profile?: ConnectedJurisdiction;
  birthVerification: boolean;
}) {
  const [record, setRecord] = useState<KhataSelection>();
  const [status, setStatus] = useState('');
  const villageName = application.landVillage || (birthVerification ? application.village : '');
  const tahasilName = application.landTahasil || (birthVerification ? application.permanentTahasil : '');
  const districtName = application.landDistrict || (birthVerification ? application.permanentDistrict : '');
  const villages = villageName && profile ? profile.jurisdiction.villages.filter(v => locationKey(v.name) === locationKey(villageName)) : [];
  const village = villages.length === 1 ? villages[0] : undefined;
  const khata = normalizeNumber(application.khata);
  const districtCode = profile?.jurisdiction.districtCode;
  const tahasilCode = profile?.jurisdiction.tahasilCode;
  const villageCode = village?.code;
  const officialVillage = village?.name;
  const local = Boolean(profile && (!districtName || locationKey(districtName) === locationKey(profile.district))
    && (!tahasilName || locationKey(tahasilName) === locationKey(profile.tahasil)));
  const validKhata = /^\d+(?:\/\d+)*$/.test(khata);

  useEffect(() => {
    setRecord(undefined);
    setStatus('');
    if (!local || !validKhata || !districtCode || !tahasilCode || !villageCode || !officialVillage) return;
    const controller = new AbortController();
    setStatus('Checking official Bhulekh RoR…');
    void lookupKhata(districtCode, tahasilCode, villageCode, officialVillage, khata, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setRecord(result);
      setStatus('');
    }).catch(error => { if (!controller.signal.aborted) setStatus(error.message); });
    return () => controller.abort();
  }, [local, validKhata, districtCode, tahasilCode, villageCode, officialVillage, khata]);

  const names = record ? [...new Set(readBhulekhTenants(record.recordedTenantsText, record.village).map(person => person.name))] : [];
  const targets = application.tenant ? [application.tenant] : [application.parent, application.applicant];
  const matches = names.map(name => ({ name, score: Math.max(...targets.map(target => compareNames(name, target))) }))
    .filter(match => match.score).sort((a, b) => b.score - a.score);
  return <div className="space-y-2">
    {status && <p role="status">{status}</p>}
    {profile && !record && !status && <p>{!validKhata ? 'Enter the application khata to search automatically.'
      : !local ? 'The application RoR location differs from your connected jurisdiction.'
      : !village ? 'Choose the village manually. The application village did not match a single configured Bhulekh village.' : ''}</p>}
    {record && <>
      <p>{record.village} · Khata {record.khata}</p>
      {matches.length === 0 && <p>No name match found. Review all recorded tenants.</p>}
      {matches.map(({ name, score }) => <div key={name}>
        <span>{name} · {score === 2 ? 'Exact spelling match' : 'Possible variation'}</span>
        {locationKey(application.relation) === 'father' && compareNames(name, application.parent) === 1 &&
          <p>Possible variation of the applicant’s father: {application.parent}</p>}{' '}
        <button type="button" onClick={() => apply(record, name)}>Use this tenant</button>
      </div>)}
      <details><summary>View all recorded tenants</summary>
        {names.map(name => <div key={name}>{name}{' '}<button type="button" onClick={() => apply(record, name)}>Use this tenant</button></div>)}
        {!names.length && <p>{record.recordedTenantsText}</p>}
      </details>
    </>}
    <details open={!profile || undefined}><summary>Manual Bhulekh lookup</summary>
      <ExtensionBhulekhLookup application={application} apply={apply} />
    </details>
  </div>;
}

export function ExtensionBhulekhLookup({ application, apply }: {
  application: ReturnType<typeof parseCertificateApplication>;
  apply: (record: KhataSelection) => void;
}) {
  const [district, setDistrict] = useState('');
  const [tahasil, setTahasil] = useState('');
  const [village, setVillage] = useState('');
  const [khata, setKhata] = useState(application.khata);
  const [tahasils, setTahasils] = useState<string[][]>([]);
  const [villages, setVillages] = useState<string[][]>([]);
  const [status, setStatus] = useState('');
  const [pending, setPending] = useState(false);
  const [record, setRecord] = useState<KhataSelection>();
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!district) return;
    const controller = new AbortController();
    setStatus(tahasil ? 'Loading villages…' : 'Loading Tahasils…');
    void fetchBhulekhLocations(district, tahasil, controller.signal, request).then(options => {
      if (controller.signal.aborted) return;
      if (tahasil) setVillages(options);
      else setTahasils(options);
      setStatus('');
    }).catch(error => { if (!controller.signal.aborted) setStatus(error.message); });
    return () => controller.abort();
  }, [district, tahasil, retry]);

  async function lookup() {
    const number = normalizeNumber(khata);
    if (!/^\d+(?:\/\d+)*$/.test(number)) { setStatus('Enter a valid khata number.'); return; }
    if (application.khata.trim() && number !== normalizeNumber(application.khata)) {
      setStatus('The khata differs from the application. Correct the reviewed application khata before fetching.');
      return;
    }
    setPending(true);
    setRecord(undefined);
    setStatus('Reading the official Bhulekh RoR…');
    try {
      setRecord(await lookupKhata(district, tahasil, village, villages.find(([code]) => code === village)?.[1] ?? '', number, AbortSignal.timeout(15000)));
      setStatus('Compare the official RoR with the application, then apply the result.');
    } catch (error) { setStatus(error instanceof Error ? error.message : 'Bhulekh lookup failed.'); }
    finally { setPending(false); }
  }

  const location = [application.landDistrict, application.landTahasil, application.landVillage].filter(Boolean).join(' · ');
  return <div className="space-y-2">
    <p>{location ? `Application RoR location: ${location}` : 'Choose the official location for the RoR.'}</p>
    <fieldset disabled={pending}>
      <LocationSelect label="Bhulekh district" value={district} options={districts} onChange={value => {
        setDistrict(value); setTahasil(''); setVillage(''); setTahasils([]); setVillages([]); setRecord(undefined); setStatus('');
      }} />
      <LocationSelect label="Bhulekh Tahasil" value={tahasil} options={tahasils} onChange={value => {
        setTahasil(value); setVillage(''); setVillages([]); setRecord(undefined);
      }} />
      <LocationSelect label="Bhulekh village" value={village} options={villages} onChange={value => { setVillage(value); setRecord(undefined); }} />
      <label>Bhulekh khata number<input value={khata} onChange={event => { setKhata(event.target.value); setRecord(undefined); }} /></label>
    </fieldset>
    <button type="button" disabled={pending || !village || !khata.trim()} onClick={() => void lookup()}>Fetch Bhulekh RoR</button>
    {status && <p role="status">{status}</p>}
    {district && !pending && (tahasil ? !villages.length : !tahasils.length) && <button type="button" onClick={() => setRetry(value => value + 1)}>Reload location list</button>}
    {record && <><p>{record.village} · {record.khata}</p><p>{record.recordedTenantsText}</p>
      <button type="button" onClick={() => apply(record)}>Use reviewed RoR</button></>}
  </div>;
}
