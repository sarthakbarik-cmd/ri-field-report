/**
 * Which heir details each heir screen shows, and the optional extras on its prints. Every detail is still
 * kept and shared through the RT Vault when hidden; this only changes what the screen and print show.
 * The defaults are the layout each screen had before the setting existed, except Legal Heir's printed Aadhaar (off). Official print columns are fixed.
 */
export type HeirScreen = 'legalHeir' | 'column2' | 'khana2' | 'ppas' | 'lrms';
export type HeirField = 'age' | 'deathYear' | 'marital' | 'mobile' | 'address' | 'aadhaar'
  | 'printAadhaar' | 'printMobile' | 'printAge';

export const heirScreenNames: Record<HeirScreen, string> = {
  legalHeir: 'Legal Heir', column2: 'Column 2', khana2: 'Offline Khana-2', ppas: 'PPAS', lrms: 'LRMS / Pre-settlement',
};

export const heirFieldLabels: Record<HeirField, string> = {
  age: 'Age and birth year (ବୟସ ଓ ଜନ୍ମ ବର୍ଷ)',
  deathYear: 'Year of death (ମୃତ୍ୟୁ ବର୍ଷ)',
  marital: 'Marital status (ବୈବାହିକ ସ୍ଥିତି)',
  mobile: 'Mobile (ମୋବାଇଲ)',
  address: 'Address (ଠିକଣା)',
  aadhaar: 'Aadhaar (ଆଧାର)',
  printAadhaar: 'Print: Aadhaar last 4 digits (applicant and heirs)',
  printMobile: 'Print: mobile number',
  printAge: 'Print: age',
};

const card: HeirField[] = ['age', 'deathYear', 'marital', 'mobile', 'address', 'aadhaar'];

/** The details each screen offers, with their default (true = shown). */
export const heirFieldDefaults: Record<HeirScreen, Partial<Record<HeirField, boolean>>> = {
  legalHeir: { ...Object.fromEntries(card.map(field => [field, true])), printAadhaar: false },
  column2: Object.fromEntries(card.map(field => [field, true])),
  khana2: { ...Object.fromEntries(card.map(field => [field, field !== 'aadhaar'])), printMobile: true },
  ppas: { ...Object.fromEntries(card.map(field => [field, field !== 'aadhaar'])), printAge: false, printMobile: false },
  lrms: Object.fromEntries(card.map(field => [field, field !== 'aadhaar'])),
};

export type HeirFieldChoices = Record<string, Record<string, boolean>> | undefined;

/** Whether a screen shows a detail: the RI's choice, else the default. */
export function heirFieldOn(choices: HeirFieldChoices, screen: HeirScreen, field: HeirField) {
  return choices?.[screen]?.[field] ?? heirFieldDefaults[screen][field] ?? false;
}
