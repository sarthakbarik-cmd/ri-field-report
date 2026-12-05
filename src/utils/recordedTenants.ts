export type RecordedTenant = {
  name: string;
  relative?: { kind: 'father' | 'husband'; name: string };
  caste?: string;
  village?: string;
};

const markerPattern = String.raw`(?:ପିତା|ପି|ସ୍ୱାମୀ|ସ୍ୱା|ସ୍ଵାମୀ|ସ୍ଵା|ଜାତି|ଜା|ବାସସ୍ଥାନ|ବା|ସାକିନ|ସା|[SDW]\s*/\s*O)\s*[:：ଃ]`;
const markerKinds: Record<string, 'father' | 'husband' | 'caste' | 'village'> = {
  ପିତା: 'father', ପି: 'father', 'S/O': 'father', 'D/O': 'father',
  ସ୍ୱାମୀ: 'husband', ସ୍ୱା: 'husband', ସ୍ଵାମୀ: 'husband', ସ୍ଵା: 'husband', 'W/O': 'husband',
  ଜାତି: 'caste', ଜା: 'caste',
  ବାସସ୍ଥାନ: 'village', ବା: 'village', ସାକିନ: 'village', ସା: 'village',
};

// The relation marker follows the names it describes. Caste and residence
// apply to the group since the previous caste or residence entry.
export function parseRecordedTenants(source: string, mouza = ''): RecordedTenant[] {
  const people: RecordedTenant[] = [];
  const tokens = source.normalize('NFC').replace(/[\u200b-\u200d\ufeff]/g, '')
    .split(new RegExp(`([,;\\n]|(?<![\\p{L}\\p{M}])${markerPattern})`, 'iu'));
  let relativeStart = 0;
  let metadataStart = 0;
  let hasMetadata = false;

  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index].trim();
    if (!token || /^[,;]$/.test(token)) continue;
    const marker = markerKinds[token.replace(/[\s:：ଃ]/gu, '').toUpperCase()];
    if (!marker) {
      if (hasMetadata) {
        relativeStart = people.length;
        metadataStart = people.length;
        hasMetadata = false;
      }
      const name = token.replace(/^[0-9୦-୯]+[.)।]\s*/u, '').replace(/\s+/g, ' ');
      if (name) people.push({ name });
      continue;
    }

    const value = tokens[++index]?.trim().replace(/\s+/g, ' ').replace(/[।.]+$/u, '');
    if (!value) continue;
    if (marker === 'father' || marker === 'husband') {
      const kind = marker;
      // A husband marker identifies the immediately preceding person.
      const start = kind === 'husband' ? Math.max(relativeStart, people.length - 1) : relativeStart;
      for (const person of people.slice(start)) person.relative = { kind, name: value };
      relativeStart = people.length;
    } else {
      for (const person of people.slice(metadataStart)) {
        if (marker === 'caste') person.caste = value;
        else person.village = /^ନିଜ\s*ଗାଁ$/u.test(value) ? mouza.trim() || undefined : value;
      }
      hasMetadata = true;
    }
  }

  return people;
}

export function formatRecordedTenant(tenant: RecordedTenant, language: 'en' | 'or') {
  const odia = language === 'or';
  const relativeLabel = tenant.relative?.kind === 'husband' ? (odia ? 'ସ୍ୱାମୀ' : 'Husband') : (odia ? 'ପିତା' : 'Father');
  return [
    tenant.name,
    tenant.relative && `${relativeLabel} — ${tenant.relative.name}`,
    tenant.caste && `${odia ? 'ଜାତି' : 'Caste'} — ${tenant.caste}`,
    tenant.village && `${odia ? 'ଗ୍ରାମ' : 'Village'} — ${tenant.village}`,
  ].filter(Boolean).join(' · ');
}
