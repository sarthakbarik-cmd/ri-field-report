// Links that open Land Search's map at a village and plot, e.g. #land-search?d=7&t=3&v=150&plot=12

export interface LandLink { district: string; tahasil: string; village: string; plot?: string }

export function landMapHref(link: LandLink) {
  const query = new URLSearchParams({ d: link.district, t: link.tahasil, v: link.village, ...(link.plot ? { plot: link.plot } : {}) });
  return `${window.location.pathname}${window.location.search}#land-search?${query}`;
}

export function readLandLink(hash: string): LandLink | null {
  const [, query] = hash.split('?');
  if (!hash.startsWith('#land-search') || !query) return null;
  const p = new URLSearchParams(query);
  const district = p.get('d') ?? '', tahasil = p.get('t') ?? '', village = p.get('v') ?? '';
  if (![district, tahasil, village].every(value => /^\d+$/.test(value))) return null;
  const plot = (p.get('plot') ?? '').replace(/[^0-9/]/g, '');
  return { district, tahasil, village, ...(plot ? { plot } : {}) };
}

/** The link the app was opened with (read once, before the app tidies the address bar). */
export const initialLandLink = typeof window === 'undefined' ? null : readLandLink(window.location.hash);
