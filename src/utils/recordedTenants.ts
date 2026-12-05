export type RecordedTenant = {
  name: string;
  relative?: { kind: 'father' | 'husband'; name: string };
  caste?: string;
  village?: string;
};

// The relation marker follows the names it describes. Caste and residence
// apply to the group since the previous caste or residence entry.
export function parseRecordedTenants(source: string, mouza = ''): RecordedTenant[] {
  const people: RecordedTenant[] = [];
  const tokens = source.normalize('NFC').replace(/[\u200b-\u200d\ufeff]/g, '')
    .split(/([,;\n]|(?<!\S)(?:ପି|ସ୍ୱା|ସ୍ଵା|ଜା|ବା)\s*[:ଃ])/u);
  let relativeStart = 0;
  let metadataStart = 0;
  let hasMetadata = false;

  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index].trim();
    if (!token || /^[,;]$/.test(token)) continue;
    const marker = /^(ପି|ସ୍ୱା|ସ୍ଵା|ଜା|ବା)\s*[:ଃ]$/u.exec(token)?.[1];
    if (!marker) {
      if (hasMetadata) {
        relativeStart = people.length;
        metadataStart = people.length;
        hasMetadata = false;
      }
      people.push({ name: token.replace(/\s+/g, ' ') });
      continue;
    }

    const value = tokens[++index]?.trim().replace(/\s+/g, ' ').replace(/[।.]+$/u, '');
    if (!value) continue;
    if (marker === 'ପି' || marker === 'ସ୍ୱା' || marker === 'ସ୍ଵା') {
      const kind = marker === 'ପି' ? 'father' : 'husband';
      // A husband marker identifies the immediately preceding person.
      const start = kind === 'husband' ? Math.max(relativeStart, people.length - 1) : relativeStart;
      for (const person of people.slice(start)) person.relative = { kind, name: value };
      relativeStart = people.length;
    } else {
      for (const person of people.slice(metadataStart)) {
        if (marker === 'ଜା') person.caste = value;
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
