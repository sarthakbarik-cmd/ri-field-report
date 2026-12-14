import type { RecordedTenant } from '../types';

import { parseRecordedTenants } from './recordedTenants';

export function readBhulekhTenants(text: string, mouza: string): RecordedTenant[] {
  return parseRecordedTenants(text, mouza).map((tenant, index) => ({
    id: `bhulekh-rt-${index + 1}`,
    serialNo: index + 1,
    name: tenant.name,
    fatherOrHusbandName: tenant.relative?.name ?? '',
    ...(tenant.relative ? { relativeKind: tenant.relative.kind } : {}),
    ...(tenant.caste ? { caste: tenant.caste } : {}),
    ...(tenant.village ? { village: tenant.village } : {}),
    sourcePage: 1,
    confidence: 0.5,
  }));
}

export function buildCampTenantBranches(
  tenants: RecordedTenant[],
  previous: import('../types').Column2CampDeceasedRtGroup[],
) {
  return tenantsInUpdate(tenants).filter(tenant => tenant.status === 'Deceased').map(tenant =>
    previous.find(group => group.id === tenant.id) ?? {
      id: tenant.id, slNo: tenant.serialNo,
      deceasedRtName: tenant.name, deceasedRtFatherName: tenant.fatherOrHusbandName, heirs: [],
    });
}

/** Tenants taking part in the current update (Column 2 partial update leaves some out). */
export function tenantsInUpdate<T extends { excludedFromUpdate?: boolean }>(tenants: readonly T[]): T[] {
  return tenants.filter(tenant => !tenant.excludedFromUpdate);
}

/** For a partial update: how many of the khata's tenants it covers; undefined when it covers all. */
export function partialUpdateCount(tenants?: readonly { excludedFromUpdate?: boolean }[]) {
  if (!tenants?.length) return undefined;
  const included = tenantsInUpdate(tenants).length;
  return included < tenants.length ? { included, total: tenants.length } : undefined;
}

/** "Partial: 2 of 5 RTs", or '' for a full update. */
export function partialUpdateLabel(tenants?: readonly { excludedFromUpdate?: boolean }[]) {
  const count = partialUpdateCount(tenants);
  return count ? `Partial: ${count.included} of ${count.total} RTs` : '';
}

/** Every tenant in the update is marked alive or deceased. */
export function updateTenantsReviewed(tenants: readonly { status?: string; excludedFromUpdate?: boolean }[]) {
  return allTenantStatusesSet(tenantsInUpdate(tenants).map(tenant => tenant.status));
}

export function allTenantStatusesSet(tenants: readonly (string | undefined)[]) {
  return tenants.length > 0 && tenants.every(status => status === 'Alive' || status === 'Deceased');
}
