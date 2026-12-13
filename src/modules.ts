import { CalendarDays, CloudRain, FileText, MapPin, Search, TreeDeciduous, UserSearch, Users } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { ModuleType } from './types';

export const modules = [
  { id: 'CERTIFICATE_FORWARDING', icon: FileText, title: 'eDistrict Certificate Forwarding', odia: 'ଇ-ଜିଲ୍ଲା ପ୍ରମାଣପତ୍ର ଅଗ୍ରେଷଣ', description: 'Review caste certificate applications and prepare forwarding drafts.', odiaDescription: 'ଜାତି ପ୍ରମାଣପତ୍ର ଆବେଦନ ଯାଞ୍ଚ କରି ଅଗ୍ରେଷଣ ଖସଡ଼ା ପ୍ରସ୍ତୁତ କରନ୍ତୁ।' },
  { id: 'LRMS_MUTATION', icon: FileText, title: 'LRMS Mutation Forwarding', odia: 'LRMS ମ୍ୟୁଟେସନ୍ ପ୍ରେରଣ', description: 'Paste and review the mutation case and land schedule.', odiaDescription: 'ମ୍ୟୁଟେସନ୍ ମାମଲା ଓ ଜମି ବିବରଣୀ ଯାଞ୍ଚ କରନ୍ତୁ।' },
  { id: 'WORK_DESK', icon: CalendarDays, title: 'Office Desk', odia: 'କାର୍ଯ୍ୟାଳୟ ପଞ୍ଜି', description: 'Inward letters, Dispatch, the calendar, tasks and grievances, with what is due today.', odiaDescription: 'ପ୍ରାପ୍ତ ପତ୍ର, ପ୍ରେରଣ, କ୍ୟାଲେଣ୍ଡର, କାର୍ଯ୍ୟ ଓ ଅଭିଯୋଗ, ଏବଂ ଆଜିର ବାକି କାମ।' },
  { id: 'ENCROACHMENT', icon: MapPin, title: 'G Form & Register IV', odia: 'ଖ ଫର୍ମ ଓ ରେଜିଷ୍ଟର IV', description: 'Issue encroachment reports and export Register IV.', odiaDescription: 'ଜବରଦଖଲ ରିପୋର୍ଟ ଜାରି କରନ୍ତୁ ଓ ରେଜିଷ୍ଟର IV ଡାଉନଲୋଡ୍ କରନ୍ତୁ।' },
  { id: 'KHANA_2', icon: FileText, title: 'Column 2 Correction', odia: 'ଖାନା-୨ ସଂଶୋଧନ', description: 'Start with Annexure II and choose the correction route.', odiaDescription: 'କ୍ୟାମ୍ପ ତଦନ୍ତ ତଥ୍ୟ ସଂଗ୍ରହ କରନ୍ତୁ କିମ୍ବା ଅଫଲାଇନ୍ ସଂଶୋଧନ କାଗଜପତ୍ର ପ୍ରସ୍ତୁତ କରନ୍ତୁ।' },
  { id: 'FARMER_VERIFICATION', icon: TreeDeciduous, title: 'Farmer Land Share (PPAS)', odia: 'କୃଷକ ବଂଶାବଳୀ ଓ ଜମି ଭାଗ', description: 'Verify farmer genealogy and prepare land-share reports.', odiaDescription: 'କୃଷକଙ୍କ ବଂଶାବଳୀ ଯାଞ୍ଚ କରି ଜମି ଭାଗ ରିପୋର୍ଟ ପ୍ରସ୍ତୁତ କରନ୍ତୁ।' },
  { id: 'LEGAL_HEIR_ENQUIRY', icon: Users, title: 'Legal Heir Enquiry', odia: 'ଉତ୍ତରାଧିକାରୀ ପ୍ରମାଣପତ୍ର ତଦନ୍ତ', description: 'Record family details and prepare legal-heir enquiry reports.', odiaDescription: 'ପରିବାର ତଥ୍ୟ ଲେଖନ୍ତୁ ଓ ଉତ୍ତରାଧିକାରୀ ତଦନ୍ତ ରିପୋର୍ଟ ପ୍ରସ୍ତୁତ କରନ୍ତୁ।' },
  { id: 'LAND_LOOKUP', icon: Search, title: 'Quick Land Lookup', odia: 'ଭୂଲେଖ ଓ ଭୂନକ୍ଷା ଖୋଜା', description: 'Look up a khata or plot from Bhulekh for your RI circle.', odiaDescription: 'ନିଜ ରାଜସ୍ୱ ମଣ୍ଡଳର ଖତିୟାନ କିମ୍ବା ପ୍ଲଟ ଭୂଲେଖରୁ ଖୋଜନ୍ତୁ।' },
  { id: 'LAND_SEARCH', icon: UserSearch, title: 'Land Search (Beta)', odia: 'ଜମି ଖୋଜା (ପରୀକ୍ଷାମୂଳକ)', description: 'Find land by owner name in English or Odia, by village or plot, and on the map.', odiaDescription: 'ମାଲିକଙ୍କ ନାମ (ଇଂରାଜୀ ବା ଓଡ଼ିଆ), ଗ୍ରାମ, ପ୍ଲଟ ବା ମାନଚିତ୍ରରୁ ଜମି ଖୋଜନ୍ତୁ।' },
  { id: 'DISASTER_MANAGEMENT', icon: CloudRain, title: 'Disaster Damage & Relief', odia: 'ବିପର୍ଯ୍ୟୟ ଓ ଗୃହ କ୍ଷତିଗ୍ରସ୍ତ ତଦନ୍ତ', description: 'Record damage, photo evidence, and assistance details.', odiaDescription: 'କ୍ଷୟକ୍ଷତି, ଫଟୋ ପ୍ରମାଣ ଓ ସହାୟତା ବିବରଣୀ ଲେଖନ୍ତୁ।' },
] as const satisfies readonly {
  id: Exclude<ModuleType, 'HOME'>;
  icon: LucideIcon;
  title: string;
  odia: string;
  description: string;
  odiaDescription: string;
}[];
