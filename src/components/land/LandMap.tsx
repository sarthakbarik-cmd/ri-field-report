import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Crosshair, Eye, EyeOff, Layers } from 'lucide-react';
import { copiedLayers, copiedPlotsIn, meets, plotBox } from '../../lib/landSearch/villageCopy';
import { plotTiles } from '../../lib/landSearch/plotTiles';
import { ORSAC, layersInView, plotAt, tahasilBox, type PlotFeature } from '../../lib/landSearch/orsac';

const PLOT_ZOOM = 15;

/** Satellite / street map with 4kGeo plot outlines. A chosen village's sheet is drawn on top and can be tapped. */
export default function LandMap({ district, tahasil, sheet, highlight, khata, onPick, language }: {
  district: string; tahasil: string; language: 'en' | 'or';
  /** All plots of the chosen village (drawn bright, tappable). */
  sheet: PlotFeature[];
  /** Plot(s) to outline in yellow and zoom to. */
  highlight: PlotFeature[];
  /** All plots of one khata, in blue under the chosen plot. */
  khata: PlotFeature[];
  onPick: (feature: PlotFeature | null) => void;
}) {
  const t = (en: string, or: string) => language === 'or' ? or : en;
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const sheetLayer = useRef<L.GeoJSON | null>(null);
  const highlightLayer = useRef<L.GeoJSON | null>(null);
  const khataLayer = useRef<L.GeoJSON | null>(null);
  const plotsLayer = useRef<L.TileLayer.WMS | null>(null);
  const copyLayer = useRef<L.GridLayer | null>(null);
  const you = useRef<L.CircleMarker | null>(null);
  const bases = useRef<{ satellite: L.TileLayer; street: L.TileLayer } | null>(null);
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;
  /** Plots of the villages around the chosen one: hidden until asked for, and hidden again for the next village. */
  const [sides, setSides] = useState(false);
  const alone = sheet.length > 0 && !sides;
  const shown = useRef({ sheet, alone });
  shown.current = { sheet, alone };
  const refreshRef = useRef<() => void>(() => undefined);
  const [base, setBase] = useState<'satellite' | 'street'>('satellite');
  const [zoom, setZoom] = useState(0);
  const [status, setStatus] = useState('');

  const identify = async (lat: number, lng: number) => {
    setStatus(t('Finding the plot here…', 'ଏଠାର ପ୍ଲଟ ଖୋଜୁଛି…'));
    try {
      const feature = await plotAt(lat, lng);
      onPickRef.current(feature);
      setStatus(feature ? '' : t('No plot found at this point.', 'ଏଠାରେ କୌଣସି ପ୍ଲଟ ମିଳିଲା ନାହିଁ।'));
    } catch {
      setStatus(t('The map service did not answer. Try again.', 'ମାନଚିତ୍ର ସେବା ଉତ୍ତର ଦେଲା ନାହିଁ। ପୁଣି ଚେଷ୍ଟା କରନ୍ତୁ।'));
    }
  };

  useEffect(() => {
    if (!box.current) return;
    const m = L.map(box.current, { zoomControl: true, maxZoom: 21, preferCanvas: true });
    const satellite = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
      // Rural Odisha imagery stops around zoom 17; stretch that rather than show 'no data' tiles.
      maxNativeZoom: 17, maxZoom: 21, attribution: 'Imagery © Esri, Maxar, Earthstar Geographics',
    });
    const street = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxNativeZoom: 19, maxZoom: 21, attribution: '© OpenStreetMap contributors' });
    bases.current = { satellite, street };
    satellite.addTo(m);
    const plots = L.tileLayer.wms(`${ORSAC}wms`, {
      layers: '', format: 'image/png', transparent: true, version: '1.1.1', minZoom: PLOT_ZOOM - 1, maxZoom: 21,
      attribution: 'Cadastral map © ORSAC 4kGeo, Govt. of Odisha',
    } as L.WMSOptions);
    plotsLayer.current = plots;
    // Where our own copy has the plots, it is drawn instead of asking the (often slow) map service for pictures.
    // With side villages hidden, only the chosen village's numbers are drawn (its outlines are the yellow sheet).
    const copy = plotTiles(async area => shown.current.alone
      ? { features: shown.current.sheet.filter(feature => meets(plotBox(feature), area)), lines: false }
      : { features: (await copiedLayers()).length ? await copiedPlotsIn([area]) : [], lines: true }, { minZoom: PLOT_ZOOM, maxZoom: 21, attribution: 'Cadastral map © ORSAC 4kGeo, Govt. of Odisha' });
    copyLayer.current = copy;
    let copied: string[] = [];
    void copiedLayers().then(names => { if (map.current !== m || !names.length) return; copied = names; refreshLayers(); });
    copy.addTo(m);
    const refreshLayers = () => {
      const b = m.getBounds();
      const names = shown.current.alone ? '' : layersInView([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]).filter(l => !copied.includes(l.layer)).map(l => 'revenue:' + l.layer).join(',');
      setZoom(m.getZoom());
      if (!names) { plots.remove(); return; }
      if ((plots.wmsParams as { layers: string }).layers !== names) plots.setParams({ layers: names } as never);
      if (!m.hasLayer(plots)) plots.addTo(m);
    };
    refreshRef.current = refreshLayers;
    m.on('moveend zoomend', refreshLayers);
    m.on('click', event => {
      if (m.getZoom() < PLOT_ZOOM) { setStatus(t('Zoom in closer to tap a plot.', 'ପ୍ଲଟ ବାଛିବାକୁ ଆହୁରି ଜୁମ୍ କରନ୍ତୁ।')); return; }
      void identify(event.latlng.lat, event.latlng.lng);
    });
    m.setView([20.5, 84.4], 7);
    map.current = m;
    refreshLayers();
    return () => { m.remove(); map.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Tahasil view when nothing else is chosen. Not animated, like the village below: Leaflet drops a new view asked for during a zoom.
  useEffect(() => {
    const area = tahasilBox(district, tahasil);
    if (map.current && area && !sheet.length && !highlight.length) map.current.fitBounds([[area[1], area[0]], [area[3], area[2]]], { animate: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [district, tahasil]);

  // Village sheet: bright outlines, tappable without a network request; other villages fade.
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    sheetLayer.current?.remove();
    sheetLayer.current = null;
    plotsLayer.current?.setOpacity(sheet.length ? 0.45 : 1);
    if (!sheet.length) setSides(false);
    if (!sheet.length) return;
    sheetLayer.current = L.geoJSON(sheet as never, {
      style: { color: '#fde047', weight: 1.2, fillOpacity: 0.04, fillColor: '#fde047' },
      onEachFeature: (feature, layer) => layer.on('click', event => { L.DomEvent.stopPropagation(event); onPickRef.current(feature as unknown as PlotFeature); }),
    }).addTo(m);
    khataLayer.current?.bringToFront();
    highlightLayer.current?.bringToFront();
    if (!highlight.length && !khata.length) m.fitBounds(sheetLayer.current.getBounds(), { padding: [20, 20], animate: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheet]);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    highlightLayer.current?.remove();
    highlightLayer.current = null;
    if (!highlight.length) return;
    highlightLayer.current = L.geoJSON(highlight as never, { interactive: false, style: { color: '#f97316', weight: 4, fillColor: '#f97316', fillOpacity: 0.2 } }).addTo(m);
    // While a khata is shown, tapping a plot already in view must not zoom away from the rest of it.
    const bounds = highlightLayer.current.getBounds();
    if (!khata.length || !m.getBounds().contains(bounds)) m.fitBounds(bounds, { maxZoom: 18, padding: [40, 40] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [highlight]);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    khataLayer.current?.remove();
    khataLayer.current = null;
    if (!khata.length) return;
    khataLayer.current = L.geoJSON(khata as never, { interactive: false, style: { color: '#38bdf8', weight: 3, fillColor: '#2563eb', fillOpacity: 0.4 } }).addTo(m);
    highlightLayer.current?.bringToFront();
    m.fitBounds(khataLayer.current.getBounds(), { maxZoom: 18, padding: [40, 40] });
  }, [khata]);

  useEffect(() => {
    refreshRef.current();
    copyLayer.current?.redraw();
  }, [sheet, alone]);

  useEffect(() => {
    if (!map.current || !bases.current) return;
    const { satellite, street } = bases.current;
    (base === 'satellite' ? street : satellite).remove();
    (base === 'satellite' ? satellite : street).addTo(map.current).bringToBack();
  }, [base]);

  const locate = () => {
    if (!navigator.geolocation) { setStatus(t('Location is not available on this device.', 'ଏହି ଯନ୍ତ୍ରରେ ଅବସ୍ଥାନ ଉପଲବ୍ଧ ନାହିଁ।')); return; }
    setStatus(t('Finding your location…', 'ଆପଣଙ୍କ ଅବସ୍ଥାନ ଖୋଜୁଛି…'));
    navigator.geolocation.getCurrentPosition(position => {
      const { latitude, longitude, accuracy } = position.coords;
      if (!map.current) return;
      you.current?.remove();
      you.current = L.circleMarker([latitude, longitude], { radius: 8, color: '#fff', weight: 3, fillColor: '#2563eb', fillOpacity: 1 })
        .bindTooltip(t(`You are here (±${Math.round(accuracy)} m)`, `ଆପଣ ଏଠାରେ (±${Math.round(accuracy)} ମି)`)).addTo(map.current);
      map.current.setView([latitude, longitude], 18);
      void identify(latitude, longitude);
    }, () => setStatus(t('Could not get your location. Allow location access and try again.', 'ଅବସ୍ଥାନ ମିଳିଲା ନାହିଁ। ଅନୁମତି ଦେଇ ପୁଣି ଚେଷ୍ଟା କରନ୍ତୁ।')),
    { enableHighAccuracy: true, timeout: 20000, maximumAge: 10000 });
  };

  return <div className="space-y-2">
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" onClick={locate} className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white">
        <Crosshair aria-hidden="true" className="h-4 w-4" />{t('Use my location', 'ମୋ ଅବସ୍ଥାନ')}
      </button>
      <button type="button" onClick={() => setBase(value => value === 'satellite' ? 'street' : 'satellite')}
        className="inline-flex items-center gap-2 rounded-lg border bg-white px-3 py-2 text-sm font-semibold">
        <Layers aria-hidden="true" className="h-4 w-4" />{base === 'satellite' ? t('Street map', 'ରାସ୍ତା ମାନଚିତ୍ର') : t('Satellite', 'ଉପଗ୍ରହ ଚିତ୍ର')}
      </button>
      {sheet.length > 0 && <button type="button" onClick={() => setSides(value => !value)} className="inline-flex items-center gap-2 rounded-lg border bg-white px-3 py-2 text-sm font-semibold">
        {sides ? <EyeOff aria-hidden="true" className="h-4 w-4" /> : <Eye aria-hidden="true" className="h-4 w-4" />}{sides ? t('Hide side villages', 'ପାଖ ଗ୍ରାମ ଲୁଚାନ୍ତୁ') : t('Show side villages', 'ପାଖ ଗ୍ରାମ ଦେଖାନ୍ତୁ')}
      </button>}
      <span role="status" className="text-sm text-slate-700">
        {status || (zoom < PLOT_ZOOM - 1 && !sheet.length ? t('Zoom in to see plot outlines.', 'ପ୍ଲଟ ସୀମା ଦେଖିବାକୁ ଜୁମ୍ କରନ୍ତୁ।') : t('Tap a plot to see its details.', 'ବିବରଣୀ ପାଇଁ ପ୍ଲଟ ଉପରେ ଟାପ୍ କରନ୍ତୁ।'))}
      </span>
    </div>
    <div ref={box} className="land-map h-[60vh] min-h-[360px] w-full overflow-hidden rounded-xl border" role="application"
      aria-label={t('Cadastral map', 'ଭୂନକ୍ଷା ମାନଚିତ୍ର')} />
    <p className="text-xs text-slate-600">{t('Plot positions are approximate and not for legal use. Map: ORSAC 4kGeo; imagery: Esri / OpenStreetMap.',
      'ପ୍ଲଟର ଅବସ୍ଥାନ ଆନୁମାନିକ, ଆଇନଗତ ବ୍ୟବହାର ପାଇଁ ନୁହେଁ। ମାନଚିତ୍ର: ORSAC 4kGeo।')}</p>
  </div>;
}
