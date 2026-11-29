import type { RIProfile } from '../types';

const odiaPlaces = new Map([
  ['chimila', 'ଚିମିଳା'],
  ['champua', 'ଚମ୍ପୁଆ'],
  ['kendujhar', 'କେନ୍ଦୁଝର'],
  ['keonjhar', 'କେନ୍ଦୁଝର'],
]);

function odiaPlace(value?: string) {
  const label = value?.trim() ?? '';
  const odia = label.match(/[\u0B00-\u0B7F]+(?:\s+[\u0B00-\u0B7F]+)*/u)?.[0];
  return odia || odiaPlaces.get(label.toLowerCase().replace(/\s+circle$/, '')) || label;
}

export function odiaProfileLabels(profile: RIProfile) {
  return {
    name: profile.riNameOdia?.trim() || profile.riName,
    circle: profile.riCircleOdia?.trim() || odiaPlace(profile.riCircle),
    tahasil: profile.tahasilOdia?.trim() || odiaPlace(profile.tahasil),
    district: profile.districtOdia?.trim() || odiaPlace(profile.district),
  };
}
