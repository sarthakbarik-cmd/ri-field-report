export function parseCertificateApplication(source: string) {
  const sections: Record<string, Record<string, string>> = {};
  const referenceLabel = /^(?:application\s*(?:reference\s*)?(?:number|no\.?|id)|application\s*ref\.?\s*(?:number|no\.?)?)\s*(?:[:：#-]\s*)?(.*)$/i;
  const referenceValue = /\bE\s*[-–]\s*[A-Z0-9]+\s*\/\s*\d{4}\s*\/\s*\d+\b/i;
  let reference = '';
  let expectingReference = false;
  let section = 'personal details';
  let field = '';
  const normalizeLabel = (value: string) => value.toLowerCase().replace(/[’]/g, "'").replace(/\s+/g, ' ').trim();
  for (const raw of source.normalize('NFC').split(/\r?\n/)) {
    const line = raw.replace(/\*\*/g, '').replace(/\u00a0/g, ' ').trim();
    if (!line) continue;
    const referenceMatch = line.match(referenceLabel);
    if (referenceMatch || expectingReference) {
      const candidate = (referenceMatch ? referenceMatch[1] : line).match(referenceValue);
      reference = reference || candidate?.[0] || '';
      expectingReference = Boolean(referenceMatch && !referenceMatch[1].trim());
    }
    if (/^(personal details|parent's details|contact details|present address|submitter's details|other details|permanent address|land record details|caste details|declaration|annexure list|additional details)$/i.test(normalizeLabel(line))) {
      section = normalizeLabel(line);
      field = '';
      continue;
    }
    if (section === 'additional details' && normalizeLabel(line) === 'application reference number') {
      field = 'application reference number';
      continue;
    }
    const match = line.match(/^([^:]+?)\s*:\s*(.*)$/);
    if (match) {
      field = normalizeLabel(match[1]);
      (sections[section] ??= {})[field] = match[2].trim();
    } else if (field && !sections[section]?.[field]) {
      (sections[section] ??= {})[field] = line;
      field = '';
    }
  }
  const get = (section: string, field: string) => sections[section]?.[field] ?? '';
  const permanent = /^yes$/i.test(get('permanent address', 'same as present address')) ? 'present address' : 'permanent address';
  const office = source.replace(/\*\*/g, '').match(/(?:applied to the office|applying office)\s*[:：]?\s*([^\r\n]+(?:\r?\n[^\r\n]+)?)/i)?.[1] ?? '';
  const officeTahasil = office.match(/(?:tehsil|tahasil)\s*[-:–]\s*([^()\r\n*]+)/i)?.[1]?.trim()
    || office.match(/tehsildar|tahasildar/i) && office.match(/(?:tehsildar|tahasildar)\s*[,–:-]\s*([^()\r\n*]+)/i)?.[1]?.trim() || '';
  return {
    reference: (reference || source.match(referenceValue)?.[0] || get('additional details', 'application reference number'))
      .replace(/\s/g, '').replace('–', '-').toUpperCase(),
    salutation: get('personal details', 'salutation'),
    gender: get('personal details', 'gender'),
    applicant: get('personal details', "applicant's name"),
    parent: get("parent's details", "father's name") || get('personal details', "father's name") || get("parent's details", "father name") || get("personal details", "father name"),
    officeTahasil,
    permanentTahasil: get(permanent, 'tehsil'),
    permanentDistrict: get(permanent, 'district'),
    spouse: get('personal details', "husband's name"),
    presentVillage: get('present address', 'village') || get('present address', 'village(name)'),
    presentCircle: get('present address', 'ri circle') || get('present address', 'ri'),
    presentTahasil: get('present address', 'tehsil'),
    village: get(permanent, 'village') || get(permanent, 'village(name)'),
    circle: get(permanent, 'ri circle'),
    tahasil: get(permanent, 'tehsil'),
    purpose: get('other details', 'purpose'),
    landVillage: get('land record details', 'village'),
    landTahasil: get('land record details', 'tehsil'),
    landDistrict: get('land record details', 'district'),
    khata: get('land record details', 'khata no.'),
    tenant: get('land record details', 'recordedtenant (land owner)'),
    relation: get('land record details', 'relation of the applicant with the recordedtenant'),
    community: Object.values(sections['caste details'] ?? {}).find(Boolean) ?? '',
  };
}

export function normalizeCertificateName(value: string) {
  return value.normalize('NFC').toLowerCase().trim().replace(/\s+/g, ' ');
}
