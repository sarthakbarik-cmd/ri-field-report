import { CalendarDays, CloudRain, FileText, Mail, MapPin, Ruler, TreeDeciduous, UserSearch, Users } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { ModuleType } from './types';

/** Workspaces in their default order (Home cards and the header menu). Each RI can rearrange their own. */
export const modules = [
  { id: 'LETTERS', icon: Mail, title: 'Letters', odia: 'ପତ୍ର ପଞ୍ଜି', description: 'Received letters by what is overdue, pending and done, and the register of sent letters.', odiaDescription: 'ପ୍ରାପ୍ତ ପତ୍ର (ବିଳମ୍ବ, ବାକି, ସମ୍ପୂର୍ଣ୍ଣ) ଓ ପ୍ରେରିତ ପତ୍ରର ପଞ୍ଜି।' },
  { id: 'WORK_DESK', icon: CalendarDays, title: 'Office Desk', odia: 'କାର୍ଯ୍ୟାଳୟ ପଞ୍ଜି', description: 'Write letters, the calendar, tasks and grievances, with what is due today.', odiaDescription: 'ପତ୍ର ଲେଖା, କ୍ୟାଲେଣ୍ଡର, କାର୍ଯ୍ୟ ଓ ଅଭିଯୋଗ, ଏବଂ ଆଜିର ବାକି କାମ।' },
  { id: 'DEMARCATION', icon: Ruler, title: 'Demarcation', odia: 'ସୀମା ନିର୍ଦ୍ଧାରଣ', description: 'Demarcation cases from the Tahasildar\'s letter to the portal upload: date, police letter, notices, field day.', odiaDescription: 'ତହସିଲଦାରଙ୍କ ପତ୍ରରୁ ପୋର୍ଟାଲ ଅପଲୋଡ ପର୍ଯ୍ୟନ୍ତ ସୀମା ନିର୍ଦ୍ଧାରଣ ମାମଲା: ତାରିଖ, ପୋଲିସ ପତ୍ର, ନୋଟିସ, ଘଟଣାସ୍ଥଳ।' },
  { id: 'LAND_SEARCH', icon: UserSearch, title: 'Land Search (Beta)', odia: 'ଜମି ଖୋଜା (ପରୀକ୍ଷାମୂଳକ)', description: 'Find land in your RI circle by khata, plot, village, owner name (English or Odia) or on the map.', odiaDescription: 'ଖତିୟାନ, ପ୍ଲଟ, ଗ୍ରାମ, ମାଲିକଙ୍କ ନାମ ବା ମାନଚିତ୍ରରୁ ନିଜ ମଣ୍ଡଳର ଜମି ଖୋଜନ୍ତୁ।' },
  { id: 'LEGAL_HEIR_ENQUIRY', icon: Users, title: 'Legal Heir Enquiry', odia: 'ଉତ୍ତରାଧିକାରୀ ପ୍ରମାଣପତ୍ର ତଦନ୍ତ', description: 'Record family details and prepare legal-heir enquiry reports.', odiaDescription: 'ପରିବାର ତଥ୍ୟ ଲେଖନ୍ତୁ ଓ ଉତ୍ତରାଧିକାରୀ ତଦନ୍ତ ରିପୋର୍ଟ ପ୍ରସ୍ତୁତ କରନ୍ତୁ।' },
  { id: 'KHANA_2', icon: FileText, title: 'Column 2 Correction', odia: 'ଖାନା-୨ ସଂଶୋଧନ', description: 'Start with Annexure II and choose the correction route.', odiaDescription: 'କ୍ୟାମ୍ପ ତଦନ୍ତ ତଥ୍ୟ ସଂଗ୍ରହ କରନ୍ତୁ କିମ୍ବା ଅଫଲାଇନ୍ ସଂଶୋଧନ କାଗଜପତ୍ର ପ୍ରସ୍ତୁତ କରନ୍ତୁ।' },
  { id: 'ENCROACHMENT', icon: MapPin, title: 'G Form & Register IV', odia: 'G ଫର୍ମ ଓ ରେଜିଷ୍ଟର IV', description: 'Issue encroachment reports and export Register IV.', odiaDescription: 'ଜବରଦଖଲ ରିପୋର୍ଟ ଜାରି କରନ୍ତୁ ଓ ରେଜିଷ୍ଟର IV ଡାଉନଲୋଡ୍ କରନ୍ତୁ।' },
  { id: 'LRMS_MUTATION', icon: FileText, title: 'LRMS Mutation Forwarding', odia: 'LRMS ମ୍ୟୁଟେସନ୍ ପ୍ରେରଣ', description: 'Paste and review the mutation case and land schedule.', odiaDescription: 'ମ୍ୟୁଟେସନ୍ ମାମଲା ଓ ଜମି ବିବରଣୀ ଯାଞ୍ଚ କରନ୍ତୁ।' },
  { id: 'CERTIFICATE_FORWARDING', icon: FileText, title: 'eDistrict Certificate Forwarding', odia: 'ଇ-ଜିଲ୍ଲା ପ୍ରମାଣପତ୍ର ଅଗ୍ରେଷଣ', description: 'Review caste certificate applications and prepare forwarding drafts.', odiaDescription: 'ଜାତି ପ୍ରମାଣପତ୍ର ଆବେଦନ ଯାଞ୍ଚ କରି ଅଗ୍ରେଷଣ ଖସଡ଼ା ପ୍ରସ୍ତୁତ କରନ୍ତୁ।' },
  { id: 'DISASTER_MANAGEMENT', icon: CloudRain, title: 'Disaster Damage & Relief', odia: 'ବିପର୍ଯ୍ୟୟ ଓ ଗୃହ କ୍ଷତିଗ୍ରସ୍ତ ତଦନ୍ତ', description: 'Record damage, photo evidence, and assistance details.', odiaDescription: 'କ୍ଷୟକ୍ଷତି, ଫଟୋ ପ୍ରମାଣ ଓ ସହାୟତା ବିବରଣୀ ଲେଖନ୍ତୁ।' },
  { id: 'FARMER_VERIFICATION', icon: TreeDeciduous, title: 'Farmer Land Share (PPAS)', odia: 'କୃଷକ ବଂଶାବଳୀ ଓ ଜମି ଭାଗ', description: 'Verify farmer genealogy and prepare land-share reports.', odiaDescription: 'କୃଷକଙ୍କ ବଂଶାବଳୀ ଯାଞ୍ଚ କରି ଜମି ଭାଗ ରିପୋର୍ଟ ପ୍ରସ୍ତୁତ କରନ୍ତୁ।' },
] as const satisfies readonly {
  id: Exclude<ModuleType, 'HOME'>;
  icon: LucideIcon;
  title: string;
  odia: string;
  description: string;
  odiaDescription: string;
}[];

export type WorkspaceModule = (typeof modules)[number];
export type WorkspaceId = WorkspaceModule['id'];

/** The office's own sections: a row of their own at the top of Home, always first. */
export const officeIds: readonly WorkspaceId[] = ['LETTERS', 'WORK_DESK'];
export const isOffice = (module: WorkspaceModule) => officeIds.includes(module.id);
const officeFirst = (list: WorkspaceModule[]) => [...modules.filter(isOffice), ...list.filter(module => !isOffice(module))];

/**
 * Workspaces in a saved order. Unknown ids (a workspace since removed) are ignored; a workspace the saved order
 * does not list (added in a later version) is placed at its default position. The office sections always come first.
 */
export function orderModules(order?: readonly string[] | null): WorkspaceModule[] {
  if (!order?.length) return [...modules];
  const byId = new Map<string, WorkspaceModule>(modules.map(module => [module.id, module]));
  const result: WorkspaceModule[] = [];
  for (const id of order) {
    const module = byId.get(id);
    if (module && !result.includes(module)) result.push(module);
  }
  modules.forEach((module, index) => {
    if (!result.includes(module)) result.splice(Math.min(index, result.length), 0, module);
  });
  return officeFirst(result);
}

/** Whether an order is the same as the default one. */
export function isDefaultOrder(order: readonly string[]) {
  return order.length === modules.length && modules.every((module, index) => module.id === order[index]);
}
