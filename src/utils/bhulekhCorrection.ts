import type { RecordedTenant } from '../types';

export function readBhulekhTenants(text: string): RecordedTenant[] {
  return text.split(/[,;\n]+/u).flatMap((entry, index) => {
    const line = entry.trim().replace(/^[0-9୦-୯]+[.)]\s*/u, '');
    const relative = line.match(/\s+(?:ପିତା|ପି|ସ୍ୱାମୀ|ସ୍ୱା|[SDW]\s*\/\s*O)\s*[:：]\s*/iu);
    const suffix = /\s+(?:ଜାତି|ଜା|ବାସସ୍ଥାନ|ବା|ସାକିନ|ସା)\s*[:：]/u;
    const name = (relative ? line.slice(0, relative.index) : line.split(suffix)[0]).trim();
    if (!name || suffix.test(' ' + name)) return [];
    return [{
      id: `bhulekh-rt-${index + 1}`,
      serialNo: index + 1,
      name,
      fatherOrHusbandName: relative ? line.slice(relative.index! + relative[0].length).split(suffix)[0].trim() : '',
      sourcePage: 1,
      confidence: 0.5,
    }];
  });
}

export function buildCampTenantBranches(
  tenants: RecordedTenant[],
  previous: import('../types').Column2CampDeceasedRtGroup[],
) {
  return tenants.filter(tenant => tenant.status === 'Deceased').map(tenant =>
    previous.find(group => group.id === tenant.id) ?? {
      id: tenant.id, slNo: tenant.serialNo,
      deceasedRtName: tenant.name, deceasedRtFatherName: tenant.fatherOrHusbandName, heirs: [],
    });
}

export function allTenantStatusesSet(tenants: readonly (string | undefined)[]) {
  return tenants.length > 0 && tenants.every(status => status === 'Alive' || status === 'Deceased');
}
