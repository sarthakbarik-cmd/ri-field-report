if (location.hash === '#connect-edistrict-extension') {
  window.addEventListener('ri-edistrict-share-jurisdiction', async event => {
    const source = event.detail;
    if (!source?.jurisdiction?.villages?.length) return;
    const profile = {
      riCircle: String(source.riCircle ?? ''),
      district: String(source.district ?? ''),
      tahasil: String(source.tahasil ?? ''),
      jurisdiction: {
        districtCode: String(source.jurisdiction.districtCode),
        tahasilCode: String(source.jurisdiction.tahasilCode),
        villages: source.jurisdiction.villages.map(({ code, name }) => ({ code: String(code), name: String(name) })),
      },
    };
    try {
      await chrome.storage.local.set({ edistrictJurisdiction: profile });
      window.dispatchEvent(new Event('ri-edistrict-jurisdiction-connected'));
    } catch {
      window.dispatchEvent(new Event('ri-edistrict-jurisdiction-error'));
    }
  });
}
