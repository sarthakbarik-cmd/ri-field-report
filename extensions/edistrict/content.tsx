import { AutomaticBhulekhLookup, type ConnectedJurisdiction } from './BhulekhLookup';
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { parseCertificateApplication } from '../../src/utils/certificateForwarding';
import { CertificateForwarding } from '../../src/components/modules/CertificateForwarding';

const addressFields = ['district', 'tehsil', 'tahasil', 'village', 'village(name)', 'ri', 'ri circle'];
const sectionFields: Record<string, string[]> = {
  'personal details': ['salutation', "applicant's name", 'gender', "father's name", 'father name', "husband's name"],
  "parent's details": ["father's name", 'father name'],
  'present address': addressFields,
  'permanent address': ['same as present address', ...addressFields],
  'other details': ['purpose'],
  'land record details': [...addressFields, 'khata no.', 'recordedtenant (land owner)', 'relation of the applicant with the recordedtenant'],
  'caste details': ['caste', 'schedule tribe', 'scheduled tribe', 'schedule caste', 'scheduled caste', 'community'],
  'additional details': ['application reference number', 'applied to the office'],
};

function labelKey(value: string) {
  return value.replace(/’/g, "'").replace(/\s+/g, ' ').replace(/\s*[:：]\s*$/, '').trim().toLowerCase();
}

const fieldNodes = 'label, div, span, th, td, dt, p, strong, b';

function siblingValue(node: Element, key: string) {
  let cell = node;
  while (cell.parentElement && labelKey(cell.parentElement.textContent ?? '') === key) {
    cell = cell.parentElement;
  }
  const valueCell = cell.nextElementSibling;
  return valueCell instanceof HTMLElement && valueCell.getClientRects().length
    ? valueCell.innerText.replace(/\s+/g, ' ').trim() : '';
}

function uniqueValue(values: string[]) {
  const distinct = [...new Set(values.filter(Boolean))];
  return distinct.length === 1 ? distinct[0] : '';
}

function readApplication() {
  const sections: string[] = [];
  for (const fieldset of document.querySelectorAll('fieldset')) {
    const heading = fieldset.querySelector('legend, h1, h2, h3, h4, h5, h6');
    const title = heading?.textContent?.trim() ?? '';
    const fields = sectionFields[labelKey(title)];
    if (!fields || !fieldset.getClientRects().length) continue;
    const pairs = new Map<string, string>();
    for (const node of fieldset.querySelectorAll<HTMLElement>(fieldNodes)) {
      if (node.closest('fieldset') !== fieldset || !node.getClientRects().length) continue;
      const key = labelKey(node.textContent ?? '');
      if (!fields.includes(key) || pairs.has(key)) continue;
      const value = siblingValue(node, key);
      if (value) pairs.set(key, value);
    }
    if (pairs.size) sections.push(title, ...Array.from(pairs, ([key, value]) => `${key}: ${value}`));
  }
  const imported = parseCertificateApplication(sections.join('\n'));
  if (!imported.applicant || !imported.reference) {
    const pageText = document.body.innerText;
    if (!imported.applicant) {
      const validName = (value: string) => /^[\p{L}\p{M} .'’\-]{2,120}$/u.test(value) && !/\b(?:name|details)\b/i.test(value);
      const pairedNames = Array.from(document.querySelectorAll(fieldNodes))
        .filter(node => node.getClientRects().length && /^applicant(?:'s|s)? name$/.test(labelKey(node.textContent ?? '')))
        .map(node => siblingValue(node, labelKey(node.textContent ?? ''))).filter(validName);
      const textNames = Array.from(pageText.matchAll(/^[ \t]*applicant(?:['’]s|s)? name[ \t]*[:：][ \t]*(?:\r?\n[ \t]*)?([^\r\n]+)/gim),
        match => match[1].trim()).filter(validName);
      const applicant = uniqueValue(pairedNames.length ? pairedNames : textNames);
      if (applicant) sections.push('Personal Details', `Applicant's Name: ${applicant}`);
    }
    if (!imported.reference) {
      const references = (pageText.match(/\bE\s*[-–]\s*(?:STO?|SCO?|SEBC?|OBC)\s*\/\s*\d{4}\s*\/\s*\d+\b/gi) ?? [])
        .map(value => value.replace(/\s/g, '').replace('–', '-').toUpperCase());
      const reference = uniqueValue(references);
      if (reference) sections.push('Additional Details', `Application Reference Number: ${reference}`);
    }
  }
  return sections.join('\n');
}

declare const chrome: {
  storage: {
    local: { get(key: string): Promise<{ edistrictJurisdiction?: ConnectedJurisdiction }>; remove(key: string): Promise<void> };
    onChanged: {
      addListener(callback: (changes: Record<string, { newValue?: ConnectedJurisdiction }>) => void): void;
      removeListener(callback: (changes: Record<string, { newValue?: ConnectedJurisdiction }>) => void): void;
    };
  };
};

function ConnectedForwarding({ source }: { source: string }) {
  const [profile, setProfile] = useState<ConnectedJurisdiction>();
  useEffect(() => {
    if (typeof chrome === 'undefined' || !chrome.storage) return;
    let active = true;
    void chrome.storage.local.get('edistrictJurisdiction').then(value => {
      if (active) setProfile(value.edistrictJurisdiction);
    }).catch(() => {});
    const onChange = (changes: Record<string, { newValue?: ConnectedJurisdiction }>) => {
      if ('edistrictJurisdiction' in changes) setProfile(changes.edistrictJurisdiction?.newValue);
    };
    chrome.storage.onChanged.addListener(onChange);
    return () => { active = false; chrome.storage.onChanged.removeListener(onChange); };
  }, []);
  return <>
    <div className="notice">
      {profile && <p>Connected jurisdiction: {profile.riCircle} · {profile.tahasil} · {profile.district}</p>}
      <a href="https://revenue.shopodisha.in/#connect-edistrict-extension" target="_blank" rel="noreferrer">
        {profile ? 'Refresh RI Field Report connection' : 'Connect RI Field Report'}
      </a>
      {profile && <button type="button" onClick={() => void chrome.storage.local.remove('edistrictJurisdiction')}>Disconnect</button>}
    </div>
    <CertificateForwarding importedSource={source}
      profile={{ riName: '', riCircle: profile?.riCircle ?? '', tahasil: profile?.tahasil ?? '', district: profile?.district ?? '' }}
      language="en" onProfile={() => {}} renderBhulekh={(application, apply, birthVerification) =>
        <div key={JSON.stringify([application.reference, application.landVillage, application.khata])}>
          <AutomaticBhulekhLookup application={application} apply={apply} profile={profile} birthVerification={birthVerification} />
        </div>} />
  </>;
}

const host = document.createElement('div');
const shadow = host.attachShadow({ mode: 'closed' });
const style = document.createElement('style');
style.textContent = `
  :host { all: initial; position: fixed; right: 16px; top: 12px; z-index: 2147483647;
    color: #17352a; font: 14px/1.5 system-ui, sans-serif; }
  *, *::before, *::after { box-sizing: border-box; }
  button, input, select, textarea { font: inherit; color: inherit; }
  button { border: 1px solid #94aa9f; background: white; border-radius: 8px; padding: 6px 12px; cursor: pointer; }
  button:disabled { opacity: .55; cursor: default; }
  .launch, button.bg-emerald-800 { background: #185844; color: white; }
  .panel { width: min(540px, calc(100vw - 32px)); max-height: calc(100vh - 24px); overflow: auto;
    background: #f5f8f3; border: 1px solid #a6bdb0; border-radius: 12px; box-shadow: 0 10px 32px #18332744; }
  [hidden] { display: none !important; }
  header { position: sticky; top: 0; display: flex; justify-content: space-between; align-items: center;
    background: #e4efe6; padding: 10px 16px; z-index: 1; }
  .notice { margin: 12px 16px 0; }
  section { padding: 16px; }
  section section { padding: 10px; }
  section > * + *, .space-y-3 > * + *, .space-y-2 > * + * { margin-top: 10px; }
  h1, h2, p { margin: 0; }
  h1 { font-size: 20px; }
  .border { border: 1px solid #b6c8bc; }
  .bg-white { background: white; }
  .rounded-xl, .rounded-lg { border-radius: 9px; }
  .p-4 { padding: 12px; }
  .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 9px; }
  label { display: block; }
  label.flex { display: flex; align-items: center; gap: 6px; }
  input:not([type=checkbox]), select, textarea { display: block; width: 100%; min-width: 0; padding: 6px; }
  textarea { resize: vertical; }
  @media (max-width: 520px) { .grid { grid-template-columns: 1fr; } }
`;
const launch = document.createElement('button');
launch.className = 'launch';
launch.textContent = 'Prepare forwarding';
launch.setAttribute('aria-expanded', 'false');
const panel = document.createElement('aside');
panel.className = 'panel';
panel.hidden = true;
panel.setAttribute('aria-label', 'Prepare eDistrict forwarding');
const header = document.createElement('header');
const title = document.createElement('strong');
title.textContent = 'Prepare forwarding';
const close = document.createElement('button');
close.textContent = 'Close';
const notice = document.createElement('p');
notice.className = 'notice';
const container = document.createElement('div');
header.append(title, close);
panel.append(header, notice, container);
shadow.append(style, launch, panel);
document.body.append(host);
launch.addEventListener('click', () => {
  if (!container.hasChildNodes()) {
    const source = readApplication();
    const application = parseCertificateApplication(source);
    const missing = [!application.applicant && 'applicant name', !application.reference && 'application reference'].filter(Boolean);
    notice.textContent = source
      ? missing.length ? `Review the imported fields and enter the missing ${missing.join(' and ')}.` : 'Review the imported fields before drafting.'
      : 'No application fields were detected. Paste the eDistrict application details to continue.';
    createRoot(container).render(<ConnectedForwarding source={source} />);
  }
  panel.hidden = false;
  launch.hidden = true;
  launch.setAttribute('aria-expanded', 'true');
  close.focus();
});
function collapse() {
  panel.hidden = true;
  launch.hidden = false;
  launch.setAttribute('aria-expanded', 'false');
  launch.focus();
}
close.addEventListener('click', collapse);
panel.addEventListener('keydown', event => { if (event.key === 'Escape') collapse(); });
