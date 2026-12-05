import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle, Bot, Check, ChevronDown, Cpu, KeyRound, Mail, Map as MapIcon, Plus, Save,
  RefreshCw, Smartphone, Store, Trash2, Truck, Wrench,
} from 'lucide-react';
import {
  api,
  type AdminSettingsResponse,
  type DeviceCatalogItem,
  type DevicePricingSetting,
  type RepairIssueSetting,
  type ServiceAreaSetting,
} from '../../api/client';
import { useLocale } from '../../context/LocaleContext';
import { GOOGLE_MAPS_KEY, loadGoogleMaps } from '../../lib/googleMaps';
import { ISTANBUL_DISTRICT_BOUNDARIES, ISTANBUL_DISTRICTS } from '../../data/istanbulDistrictBoundaries';
import { Button, Card, SectionLabel, Skeleton, StateBlock } from '../ui';

const SERVICE_METHODS = [
  { id: 'pickup', label: 'Pickup', short: 'PU', icon: Truck, color: '#0284c7', stroke: '#075985', bg: '#e0f2fe', text: '#075985' },
  { id: 'technician', label: 'Technician', short: 'TE', icon: Wrench, color: '#16a34a', stroke: '#166534', bg: '#dcfce7', text: '#166534' },
  { id: 'dropoff', label: 'Drop-off', short: 'DO', icon: Store, color: '#f59e0b', stroke: '#92400e', bg: '#fef3c7', text: '#92400e' },
  { id: 'post', label: 'Post', short: 'PO', icon: Mail, color: '#8b5cf6', stroke: '#5b21b6', bg: '#ede9fe', text: '#5b21b6' },
] as const;
const ALL_SERVICE_METHOD_IDS = SERVICE_METHODS.map((method) => method.id);

const PARTS_PROFILES = ['stocked', 'limited', 'special-order'];
const DEVICE_CATEGORIES = [
  { id: 'smartphone', label: 'Mobile' },
  { id: 'tablet', label: 'Tablet' },
  { id: 'smartwatch', label: 'Watch' },
];

const deviceSignature = (device: Pick<DeviceCatalogItem, 'brand' | 'category' | 'model'>) =>
  `${device.brand.toLowerCase()}:${device.category.toLowerCase()}:${device.model.toLowerCase()}`;

const districtBoundary = (name: string) => ISTANBUL_DISTRICT_BOUNDARIES[name] ?? [];

const ISTANBUL_NEIGHBORHOODS = ISTANBUL_DISTRICTS.map((district) => ({
  ...district,
  polygon: districtBoundary(district.boundaryName),
}));

const ISTANBUL_CENTER = { lat: 41.015137, lng: 28.97953 };
const FALLBACK_MAP_WIDTH = 800;
const FALLBACK_MAP_HEIGHT = 430;
const FALLBACK_PADDING = 22;
const ALL_DISTRICT_POINTS = ISTANBUL_NEIGHBORHOODS.flatMap((item) => item.polygon);
const FALLBACK_BOUNDS = ALL_DISTRICT_POINTS.reduce(
  (bounds, point) => ({
    minLat: Math.min(bounds.minLat, point.lat),
    maxLat: Math.max(bounds.maxLat, point.lat),
    minLng: Math.min(bounds.minLng, point.lng),
    maxLng: Math.max(bounds.maxLng, point.lng),
  }),
  { minLat: Infinity, maxLat: -Infinity, minLng: Infinity, maxLng: -Infinity },
);

const activeMethodsFor = (supports: string[] = []) => SERVICE_METHODS.filter((method) => supports.includes(method.id));

const serviceCoverageStyle = (supports: string[] = []) => {
  const activeMethods = activeMethodsFor(supports);
  if (activeMethods.length === 0) {
    return {
      fill: '#e5e7eb',
      stroke: '#6b7280',
      bg: '#f9fafb',
      text: '#4b5563',
      label: 'Off',
    };
  }
  if (activeMethods.length === SERVICE_METHODS.length) {
    return {
      fill: '#10b981',
      stroke: '#047857',
      bg: '#d1fae5',
      text: '#065f46',
      label: 'All services',
    };
  }
  const primary = activeMethods[0];
  return {
    fill: primary.color,
    stroke: primary.stroke,
    bg: primary.bg,
    text: primary.text,
    label: activeMethods.map((method) => method.label).join(', '),
  };
};

const serviceBadgeText = (supports: string[] = []) => {
  const activeMethods = activeMethodsFor(supports);
  return activeMethods.length ? activeMethods.map((method) => method.short).join(' ') : 'OFF';
};

const projectedFallbackPoint = (point: { lat: number; lng: number }) => {
  const usableWidth = FALLBACK_MAP_WIDTH - FALLBACK_PADDING * 2;
  const usableHeight = FALLBACK_MAP_HEIGHT - FALLBACK_PADDING * 2;
  const x = FALLBACK_PADDING + ((point.lng - FALLBACK_BOUNDS.minLng) / (FALLBACK_BOUNDS.maxLng - FALLBACK_BOUNDS.minLng)) * usableWidth;
  const y = FALLBACK_PADDING + ((FALLBACK_BOUNDS.maxLat - point.lat) / (FALLBACK_BOUNDS.maxLat - FALLBACK_BOUNDS.minLat)) * usableHeight;
  return { x, y };
};

const fallbackPathFor = (polygon: Array<{ lat: number; lng: number }>) => {
  if (!polygon.length) return '';
  return `${polygon.map((point, index) => {
    const projected = projectedFallbackPoint(point);
    return `${index === 0 ? 'M' : 'L'} ${projected.x.toFixed(1)} ${projected.y.toFixed(1)}`;
  }).join(' ')} Z`;
};

const withIstanbulNeighborhoods = (areas: ServiceAreaSetting[]) => {
  const istanbul = areas.find((area) => area.provinceCode === '34');
  const defaultSupports = istanbul?.supports?.length ? istanbul.supports : ['pickup', 'technician', 'dropoff', 'post'];
  const byCode = new Map(areas.map((area) => [area.provinceCode, area]));
  const neighborhoods = ISTANBUL_NEIGHBORHOODS.map<ServiceAreaSetting>((item) => ({
    ...byCode.get(item.id),
    provinceCode: item.id,
    province: item.name,
    hubCode: item.hubCode,
    supports: byCode.get(item.id)?.supports ?? [...defaultSupports],
    technicianCapacityPerDay: byCode.get(item.id)?.technicianCapacityPerDay ?? item.technicianCapacityPerDay,
    pickupCapacityPerDay: byCode.get(item.id)?.pickupCapacityPerDay ?? item.pickupCapacityPerDay,
  }));
  const withoutOldIstanbulDistricts = areas.filter((area) => !area.provinceCode.startsWith('34:'));
  const mergedAreas = withoutOldIstanbulDistricts;
  const postalIndex = mergedAreas.findIndex((area) => area.provinceCode === '*');
  if (postalIndex === -1) return [...mergedAreas, ...neighborhoods];
  return [...mergedAreas.slice(0, postalIndex), ...neighborhoods, ...mergedAreas.slice(postalIndex)];
};

export const AdminControlPanel: React.FC<{ section: 'ai' | 'coverage' | 'pricing' }> = ({ section }) => {
  const [settings, setSettings] = useState<AdminSettingsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setSettings(await api.adminSettings());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load settings.');
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  if (error) {
    return (
      <Card>
        <StateBlock
          tone="error"
          icon={<AlertTriangle className="w-6 h-6" />}
          title="Settings could not load"
          description={error}
          action={<Button variant="outline" onClick={load}>Retry</Button>}
        />
      </Card>
    );
  }

  if (!settings) {
    return (
      <div className="grid gap-3">
        <Card className="p-5"><Skeleton className="h-24 w-full" /></Card>
        <Card className="p-5"><Skeleton className="h-64 w-full" /></Card>
      </div>
    );
  }

  if (section === 'ai') return <AiSettingsPanel settings={settings} onSettings={setSettings} />;
  if (section === 'coverage') return <CoveragePanel settings={settings} onSettings={setSettings} />;
  return <PricingPanel settings={settings} onSettings={setSettings} />;
};

const SaveState: React.FC<{ error: string | null; saved: boolean }> = ({ error, saved }) => {
  if (error) return <p className="text-sm font-semibold text-error">{error}</p>;
  if (saved) return <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary-text"><Check className="h-4 w-4" /> Saved</p>;
  return null;
};

const DashboardSelect: React.FC<{
  value: string;
  options: Array<{ value: string; label: string; sub?: string }>;
  onChange: (value: string) => void;
  className?: string;
}> = ({ value, options, onChange, className = '' }) => {
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => option.value === value) ?? options[0];

  return (
    <div
      className={`relative ${className}`}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <button
        type="button"
        onClick={() => setOpen((next) => !next)}
        className={`flex w-full items-center justify-between gap-3 rounded-md border bg-surface px-3 text-left text-sm outline-none transition-all ${
          open ? 'border-primary ring-2 ring-primary/20' : 'border-outline-variant hover:border-outline'
        }`}
        aria-expanded={open}
      >
        <span className="min-w-0 py-2">
          <span className="block truncate font-medium text-on-background">{selected?.label ?? 'Select'}</span>
          {selected?.sub && <span className="block truncate text-xs text-on-surface-variant">{selected.sub}</span>}
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-on-surface-variant transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="absolute left-0 right-0 top-[calc(100%+6px)] z-50 max-h-64 overflow-y-auto rounded-md border border-outline-variant bg-surface p-1 shadow-lg">
          {options.map((option) => {
            const active = option.value === value;
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => {
                  onChange(option.value);
                  setOpen(false);
                }}
                className={`flex w-full items-center justify-between gap-3 rounded-md px-3 py-2 text-left text-sm transition-colors cursor-pointer ${
                  active ? 'bg-primary-container text-primary-text' : 'text-on-background hover:bg-surface-container-low'
                }`}
              >
                <span className="min-w-0">
                  <span className="block truncate font-medium">{option.label}</span>
                  {option.sub && <span className="block truncate text-xs text-on-surface-variant">{option.sub}</span>}
                </span>
                {active && <Check className="h-4 w-4 shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

const AiSettingsPanel: React.FC<{
  settings: AdminSettingsResponse;
  onSettings: (settings: AdminSettingsResponse) => void;
}> = ({ settings, onSettings }) => {
  const [provider, setProvider] = useState(settings.ai.provider);
  const [geminiModel, setGeminiModel] = useState(settings.ai.geminiModel);
  const [openaiModel, setOpenaiModel] = useState(settings.ai.openaiModel);
  const [geminiSecretReference, setGeminiSecretReference] = useState(settings.ai.geminiSecretReference || '');
  const [openaiSecretReference, setOpenaiSecretReference] = useState(settings.ai.openaiSecretReference || '');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const secretPayload: {
        geminiSecretReference?: string;
        openaiSecretReference?: string;
        clearGeminiSecretReference?: boolean;
        clearOpenAiSecretReference?: boolean;
      } = {};
      if (geminiSecretReference.trim()) secretPayload.geminiSecretReference = geminiSecretReference.trim();
      else if (settings.ai.geminiSecretReference) secretPayload.clearGeminiSecretReference = true;
      if (openaiSecretReference.trim()) secretPayload.openaiSecretReference = openaiSecretReference.trim();
      else if (settings.ai.openaiSecretReference) secretPayload.clearOpenAiSecretReference = true;
      const next = await api.updateAdminAi({ provider, geminiModel, openaiModel, ...secretPayload });
      onSettings(next);
      setGeminiSecretReference(next.ai.geminiSecretReference || '');
      setOpenaiSecretReference(next.ai.openaiSecretReference || '');
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save AI settings.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-5">
      <div className="animate-slide-up-fade flex flex-wrap items-center justify-between gap-3">
        <div>
          <SectionLabel>AI provider</SectionLabel>
          <h2 className="mt-1 text-2xl font-display font-bold">Model & token control</h2>
          <p className="text-sm text-on-surface-variant">Switch Gemini/OpenAI safely and keep the intake assistant from blocking the booking flow.</p>
        </div>
        <Button
          onClick={save}
          disabled={busy}
          aria-busy={busy}
          className={`group relative overflow-hidden active:scale-[0.98] disabled:cursor-wait ${
            busy ? 'shadow-[0_0_0_4px_rgba(0,166,90,0.16)]' : 'animate-save-button-idle'
          }`}
        >
          {!busy && <span className="animate-save-button-sweep pointer-events-none absolute inset-y-0 left-0 w-9 bg-white/25" />}
          {busy ? (
            <RefreshCw className="relative z-10 h-4 w-4 shrink-0 animate-spin" />
          ) : (
            <Save className="animate-save-icon-idle relative z-10 h-4 w-4 shrink-0 group-hover:scale-110" />
          )}
          <span className="relative z-10 whitespace-nowrap">{busy ? 'Saving...' : 'Save AI settings'}</span>
        </Button>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
        <Card className="p-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-md bg-primary-container text-primary-text">
              <Bot className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-bold">Provider</h3>
              <p className="text-sm text-on-surface-variant">Current: {provider === 'openai' ? 'OpenAI' : 'Gemini'}</p>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2">
            {(['gemini', 'openai'] as const).map((id) => (
              <button
                key={id}
                onClick={() => setProvider(id)}
                className={`h-12 rounded-md border text-sm font-semibold transition-all cursor-pointer ${
                  provider === id ? 'border-primary bg-primary text-on-primary' : 'border-outline-variant bg-surface hover:border-primary'
                }`}
              >
                {id === 'openai' ? 'OpenAI' : 'Gemini'}
              </button>
            ))}
          </div>
          <div className="mt-4 rounded-md bg-surface-container-low p-3 text-sm text-on-surface-variant">
            OpenAI mode uses transcript summarization. If an audio-only note arrives, the system falls back cleanly instead of freezing.
          </div>
        </Card>

        <Card className="p-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-md bg-surface-container text-on-surface-variant">
              <Cpu className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-bold">Model names</h3>
              <p className="text-sm text-on-surface-variant">Use provider-native model ids.</p>
            </div>
          </div>
          <div className="mt-4 grid gap-3">
            <label className="grid gap-1">
              <SectionLabel>Gemini model</SectionLabel>
              <input value={geminiModel} onChange={(e) => setGeminiModel(e.target.value)} className="h-10 rounded-md border border-outline-variant bg-surface px-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/30" />
            </label>
            <label className="grid gap-1">
              <SectionLabel>OpenAI model</SectionLabel>
              <input value={openaiModel} onChange={(e) => setOpenaiModel(e.target.value)} className="h-10 rounded-md border border-outline-variant bg-surface px-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/30" />
            </label>
          </div>
        </Card>
      </div>

      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <SectionLabel>Secret references</SectionLabel>
            <h3 className="mt-1 font-bold">Keep provider values outside application settings</h3>
          </div>
          <SaveState error={error} saved={saved} />
        </div>
        <div className="mt-4 grid gap-3 lg:grid-cols-2">
          <label className="grid gap-1">
            <span className="text-sm font-semibold">Gemini {settings.ai.geminiKeyConfigured ? '(configured)' : `(${settings.ai.secretSource.gemini})`}</span>
            <input value={geminiSecretReference} onChange={(e) => setGeminiSecretReference(e.target.value)} placeholder="GEMINI_API_KEY or deployment reference" className="h-10 rounded-md border border-outline-variant bg-surface px-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/30" />
          </label>
          <label className="grid gap-1">
            <span className="text-sm font-semibold">OpenAI {settings.ai.openaiKeyConfigured ? '(configured)' : `(${settings.ai.secretSource.openai})`}</span>
            <input value={openaiSecretReference} onChange={(e) => setOpenaiSecretReference(e.target.value)} placeholder="OPENAI_API_KEY or deployment reference" className="h-10 rounded-md border border-outline-variant bg-surface px-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/30" />
          </label>
        </div>
      </Card>
    </div>
  );
};

const GoogleIstanbulCoverageMap: React.FC<{
  areas: ServiceAreaSetting[];
  selected: string;
  onSelect: (provinceCode: string) => void;
  onToggle: (provinceCode: string) => void;
}> = ({ areas, selected, onSelect, onToggle }) => {
  const mapRef = React.useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = React.useRef<any>(null);
  const polygonsRef = React.useRef<any[]>([]);
  const markersRef = React.useRef<any[]>([]);
  const [mapState, setMapState] = useState<'loading' | 'ready' | 'missing-key' | 'error'>(
    GOOGLE_MAPS_KEY ? 'loading' : 'missing-key',
  );

  const neighborhoodAreas = useMemo(
    () => ISTANBUL_NEIGHBORHOODS.map((item) => ({
      ...item,
      area: areas.find((area) => area.provinceCode === item.id),
    })),
    [areas],
  );

  useEffect(() => {
    if (!GOOGLE_MAPS_KEY || !mapRef.current) return;
    let cancelled = false;
    loadGoogleMaps()
      .then((google) => {
        if (cancelled || !mapRef.current) return;
        if (!mapInstanceRef.current) {
          mapInstanceRef.current = new google.maps.Map(mapRef.current, {
            center: ISTANBUL_CENTER,
            zoom: 12,
            mapTypeControl: false,
            streetViewControl: false,
            fullscreenControl: true,
            clickableIcons: false,
            gestureHandling: 'greedy',
            styles: [
              { featureType: 'poi.business', stylers: [{ visibility: 'off' }] },
              { featureType: 'transit', stylers: [{ saturation: -35 }] },
            ],
          });
        }
        setMapState('ready');
      })
      .catch(() => {
        if (!cancelled) setMapState('error');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (mapState !== 'ready' || !window.google?.maps || !mapInstanceRef.current) return;
    const google = window.google;
    polygonsRef.current.forEach((polygon) => polygon.setMap(null));
    markersRef.current.forEach((marker) => marker.setMap(null));
    polygonsRef.current = [];
    markersRef.current = [];

    neighborhoodAreas.forEach((item) => {
      const supports = item.area?.supports ?? [];
      const enabled = Boolean(supports.length);
      const active = selected === item.id;
      const coverage = serviceCoverageStyle(supports);
      const polygon = new google.maps.Polygon({
        paths: item.polygon,
        map: mapInstanceRef.current,
        strokeColor: active ? '#111111' : coverage.stroke,
        strokeOpacity: active ? 1 : 0.85,
        strokeWeight: active ? 4 : 2,
        fillColor: coverage.fill,
        fillOpacity: enabled ? 0.32 : 0.45,
      });
      polygon.addListener('click', () => {
        onSelect(item.id);
        onToggle(item.id);
      });
      polygon.addListener('mouseover', () => {
        polygon.setOptions({ strokeWeight: 4, fillOpacity: enabled ? 0.46 : 0.58 });
      });
      polygon.addListener('mouseout', () => {
        polygon.setOptions({ strokeWeight: active ? 4 : 2, fillOpacity: enabled ? 0.32 : 0.45 });
      });
      polygonsRef.current.push(polygon);

      const badgeText = serviceBadgeText(supports);
      const badgeWidth = Math.max(38, badgeText.length * 8 + 16);
      const badgeSvg = `
        <svg xmlns="http://www.w3.org/2000/svg" width="${badgeWidth}" height="24" viewBox="0 0 ${badgeWidth} 24">
          <rect x="1" y="1" width="${badgeWidth - 2}" height="22" rx="8" fill="${coverage.fill}" fill-opacity="${enabled ? 0.94 : 0.9}" stroke="${active ? '#111111' : coverage.stroke}" stroke-width="${active ? 2 : 1.4}"/>
          <text x="${badgeWidth / 2}" y="16" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="9" font-weight="800" fill="${enabled ? '#ffffff' : '#374151'}">${badgeText}</text>
        </svg>
      `;
      const marker = new google.maps.Marker({
        position: item.center,
        map: mapInstanceRef.current,
        icon: {
          url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(badgeSvg)}`,
          scaledSize: new google.maps.Size(badgeWidth, 24),
          anchor: new google.maps.Point(badgeWidth / 2, 12),
        },
        title: `${item.name}: ${coverage.label}`,
        zIndex: active ? 30 : enabled ? 20 : 10,
      });
      marker.addListener('click', () => {
        onSelect(item.id);
      });
      markersRef.current.push(marker);
    });
    // Deliberately no fitBounds()/pan/zoom here — this effect re-runs on every
    // district select/toggle to restyle polygons, and re-fitting on each of
    // those would keep yanking the camera back out to the full Istanbul
    // extent. The map's initial center/zoom (set once above) is the only
    // thing that controls the default view.
  }, [mapState, neighborhoodAreas, onSelect, onToggle, selected]);

  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between border-b border-outline-variant px-5 py-4">
        <div>
          <SectionLabel>Google map coverage</SectionLabel>
          <h3 className="mt-1 font-bold">Istanbul district service map</h3>
        </div>
        <MapIcon className="h-5 w-5 text-primary-text" />
      </div>
      <div className="p-5">
        <div className="relative overflow-hidden rounded-lg border border-outline-variant bg-surface-container-low">
          <div ref={mapRef} className={`h-[480px] w-full ${mapState === 'ready' ? 'block' : 'hidden'}`} />
          {mapState !== 'ready' && (
            <div className="relative h-[480px] overflow-x-auto bg-[#eef3ef]">
              <svg viewBox="0 0 800 430" className="h-full min-w-[760px] w-full">
                <rect width="800" height="430" fill="#eef3ef" />
                <path d="M30 236 C166 192 306 186 428 200 C552 214 660 250 780 316" fill="none" stroke="#9fb8b0" strokeWidth="18" strokeLinecap="round" opacity="0.55" />
                <path d="M356 24 C390 104 400 184 388 260 C382 302 390 350 430 414" fill="none" stroke="#9fb8b0" strokeWidth="22" strokeLinecap="round" opacity="0.5" />
                {neighborhoodAreas.map((item) => {
                  const path = fallbackPathFor(item.polygon);
                  const supports = item.area?.supports ?? [];
                  const enabled = Boolean(supports.length);
                  const active = selected === item.id;
                  const coverage = serviceCoverageStyle(supports);
                  const center = projectedFallbackPoint(item.center);
                  const badge = serviceBadgeText(supports);
                  const badgeWidth = Math.max(36, badge.length * 7 + 14);
                  return (
                    <g
                      key={item.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => {
                        onSelect(item.id);
                        onToggle(item.id);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelect(item.id);
                          onToggle(item.id);
                        }
                      }}
                      className="cursor-pointer outline-none"
                    >
                      <path
                        d={path}
                        fill={coverage.fill}
                        fillOpacity={enabled ? 0.34 : 0.48}
                        stroke={active ? '#111111' : coverage.stroke}
                        strokeWidth={active ? 3 : 1.5}
                      />
                      <rect
                        x={center.x - badgeWidth / 2}
                        y={center.y - 12}
                        width={badgeWidth}
                        height="22"
                        rx="7"
                        fill={coverage.fill}
                        fillOpacity={enabled ? 0.95 : 0.9}
                        stroke={active ? '#111111' : coverage.stroke}
                        strokeWidth={active ? 2 : 1}
                      />
                      <text x={center.x} y={center.y + 2.5} textAnchor="middle" fill={enabled ? '#ffffff' : '#374151'} fontSize="9" fontWeight="800">
                        {badge}
                      </text>
                    </g>
                  );
                })}
              </svg>
              <div className="absolute left-4 top-4 rounded-md border border-outline-variant bg-surface/95 p-3 text-xs text-on-surface-variant shadow-sm">
                {mapState === 'missing-key' ? (
                  <span className="inline-flex items-center gap-2">
                    <KeyRound className="h-4 w-4 text-primary-text" />
                    Set <code className="font-mono">VITE_GOOGLE_MAPS_API_KEY</code> to load real Google Maps.
                  </span>
                ) : mapState === 'error' ? (
                  'Google Maps could not load. Check the key, billing, and referrer restrictions.'
                ) : (
                  'Loading Google Maps...'
                )}
              </div>
            </div>
          )}
          <div className="absolute bottom-4 left-4 flex flex-wrap gap-2 rounded-md border border-outline-variant bg-surface/90 p-2 text-xs font-semibold backdrop-blur">
            {SERVICE_METHODS.map((method) => (
              <span key={method.id} className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm ring-1" style={{ backgroundColor: method.color, borderColor: method.stroke }} />
                {method.short} {method.label}
              </span>
            ))}
            <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-surface-container-high ring-1 ring-outline" /> OFF</span>
          </div>
        </div>
        <p className="mt-3 text-sm text-on-surface-variant">
          Click any Istanbul district to turn every service on or off. Use the side panel to control pickup, technician, drop-off, and post separately.
        </p>
      </div>
    </Card>
  );
};

const CoveragePanel: React.FC<{
  settings: AdminSettingsResponse;
  onSettings: (settings: AdminSettingsResponse) => void;
}> = ({ settings, onSettings }) => {
  const initialAreas = useMemo(() => withIstanbulNeighborhoods(settings.coverage.areas), [settings.coverage.areas]);
  const [areas, setAreas] = useState<ServiceAreaSetting[]>(initialAreas);
  const [selected, setSelected] = useState(
    initialAreas.find((area) => area.provinceCode.startsWith('34:'))?.provinceCode || initialAreas[0]?.provinceCode || '34',
  );
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const current = areas.find((area) => area.provinceCode === selected) || areas[0];
  const currentCoverage = current ? serviceCoverageStyle(current.supports) : null;

  const updateArea = (provinceCode: string, patch: Partial<ServiceAreaSetting>) => {
    setAreas((prev) => prev.map((area) => (area.provinceCode === provinceCode ? { ...area, ...patch } : area)));
  };

  const toggleMethod = (provinceCode: string, method: string) => {
    const area = areas.find((item) => item.provinceCode === provinceCode);
    if (!area) return;
    updateArea(provinceCode, {
      supports: area.supports.includes(method)
        ? area.supports.filter((item) => item !== method)
        : [...area.supports, method],
    });
  };

  const isOrderEnabled = (area: ServiceAreaSetting) => area.supports.length > 0;

  const toggleMapArea = (provinceCode: string) => {
    const area = areas.find((item) => item.provinceCode === provinceCode);
    if (!area || area.provinceCode === '*') return;
    setSelected(provinceCode);
    updateArea(provinceCode, {
      supports: isOrderEnabled(area) ? [] : [...ALL_SERVICE_METHOD_IDS],
    });
  };

  const addArea = () => {
    const next: ServiceAreaSetting = {
      provinceCode: '00',
      province: 'New province',
      hubCode: 'NEW',
      supports: [],
      technicianCapacityPerDay: 0,
      pickupCapacityPerDay: 0,
    };
    setAreas((prev) => [next, ...prev]);
    setSelected(next.provinceCode);
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const next = await api.updateCoverage({ areas });
      onSettings(next);
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save coverage.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-5">
      <div className="animate-slide-up-fade flex flex-wrap items-center justify-between gap-3">
        <div>
          <SectionLabel>Service map</SectionLabel>
          <h2 className="mt-1 text-2xl font-display font-bold">Coverage & capacity</h2>
          <p className="text-sm text-on-surface-variant">Control where pickup, technician visits, drop-off, and postal repairs are available.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={addArea}><Plus className="h-4 w-4" /> Add area</Button>
          <Button onClick={save} disabled={busy}><Save className="h-4 w-4" /> Save coverage</Button>
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <GoogleIstanbulCoverageMap areas={areas} selected={selected} onSelect={setSelected} onToggle={toggleMapArea} />

        {current && currentCoverage && (
          <Card className="overflow-hidden">
            <div className="border-b border-outline-variant p-5" style={{ backgroundColor: currentCoverage.bg }}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <SectionLabel>Selected district</SectionLabel>
                  <h3 className="mt-1 text-xl font-display font-bold">{current.province}</h3>
                  <p className="mt-1 text-xs font-mono text-on-surface-variant">{current.provinceCode} · {current.hubCode}</p>
                </div>
                <span
                  className="shrink-0 rounded-full px-3 py-1 text-xs font-bold"
                  style={{ backgroundColor: currentCoverage.fill, color: current.supports.length ? '#ffffff' : '#374151' }}
                >
                  {current.supports.length}/4 on
                </span>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-2">
                <button
                  onClick={() => updateArea(current.provinceCode, { supports: [...ALL_SERVICE_METHOD_IDS] })}
                  className="h-10 rounded-md border border-primary/30 bg-surface/90 text-sm font-bold text-primary-text transition hover:border-primary cursor-pointer"
                >
                  All services
                </button>
                <button
                  onClick={() => updateArea(current.provinceCode, { supports: [] })}
                  className="h-10 rounded-md border border-outline-variant bg-surface/90 text-sm font-bold text-on-surface-variant transition hover:border-error hover:text-error cursor-pointer"
                >
                  Turn off
                </button>
              </div>
            </div>

            <div className="grid gap-5 p-5">
              <div className="grid gap-3">
                <label className="grid gap-1">
                  <span className="text-xs font-semibold text-on-surface-variant">District name</span>
                  <input value={current.province} onChange={(e) => updateArea(current.provinceCode, { province: e.target.value })} className="h-10 rounded-md border border-outline-variant bg-surface px-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/30" />
                </label>
                <div className="grid gap-2">
                  <label className="grid gap-1">
                    <span className="text-xs font-semibold text-on-surface-variant">Area code</span>
                    <input readOnly value={current.provinceCode} className="h-10 rounded-md border border-outline-variant bg-surface-container-low px-3 text-sm text-on-surface-variant outline-none" />
                  </label>
                  <label className="grid gap-1">
                    <span className="text-xs font-semibold text-on-surface-variant">Hub code</span>
                    <input value={current.hubCode} onChange={(e) => updateArea(current.provinceCode, { hubCode: e.target.value })} className="h-10 rounded-md border border-outline-variant bg-surface px-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/30" />
                  </label>
                </div>
              </div>

              <div>
                <SectionLabel>Available order methods</SectionLabel>
                <div className="mt-2 grid gap-2">
                  {SERVICE_METHODS.map((method) => {
                    const active = current.supports.includes(method.id);
                    const Icon = method.icon;
                    return (
                      <button
                        key={method.id}
                        onClick={() => toggleMethod(current.provinceCode, method.id)}
                        className="flex min-h-14 items-center justify-between gap-3 rounded-md border p-3 text-left transition-all cursor-pointer hover:-translate-y-0.5 hover:shadow-sm"
                        style={{
                          borderColor: active ? method.stroke : 'var(--color-outline-variant)',
                          backgroundColor: active ? method.bg : 'var(--color-surface)',
                        }}
                      >
                        <span className="flex min-w-0 items-center gap-3">
                          <span
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md"
                            style={{ backgroundColor: active ? method.color : 'var(--color-surface-container-low)', color: active ? '#ffffff' : 'var(--color-on-surface-variant)' }}
                          >
                            <Icon className="h-4 w-4" />
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-bold">{method.label}</span>
                            <span className="block text-xs font-mono text-on-surface-variant">{method.short}</span>
                          </span>
                        </span>
                        <span className="rounded-full px-2.5 py-1 text-xs font-bold" style={{ backgroundColor: active ? method.color : '#f3f4f6', color: active ? '#ffffff' : '#6b7280' }}>
                          {active ? 'On' : 'Off'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <SectionLabel>Daily capacity</SectionLabel>
                <div className="mt-2 grid gap-2 sm:grid-cols-2 xl:grid-cols-1">
                  <label className="grid gap-1 rounded-md border border-outline-variant bg-surface-container-low p-3">
                    <span className="text-xs font-semibold text-on-surface-variant">Technician/day</span>
                    <input type="number" value={current.technicianCapacityPerDay} onChange={(e) => updateArea(current.provinceCode, { technicianCapacityPerDay: Number(e.target.value) })} className="h-10 rounded-md border border-outline-variant bg-surface px-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/30" />
                  </label>
                  <label className="grid gap-1 rounded-md border border-outline-variant bg-surface-container-low p-3">
                    <span className="text-xs font-semibold text-on-surface-variant">Pickup/day</span>
                    <input type="number" value={current.pickupCapacityPerDay} onChange={(e) => updateArea(current.provinceCode, { pickupCapacityPerDay: Number(e.target.value) })} className="h-10 rounded-md border border-outline-variant bg-surface px-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/30" />
                  </label>
                </div>
              </div>

              <SaveState error={error} saved={saved} />
            </div>
          </Card>
        )}
      </div>
    </div>
  );
};

const PricingPanel: React.FC<{
  settings: AdminSettingsResponse;
  onSettings: (settings: AdminSettingsResponse) => void;
}> = ({ settings, onSettings }) => {
  const { t, usdTryRate, rateUpdatedAt, rateError, refreshRate, formatAmount } = useLocale();
  const [issues] = useState<RepairIssueSetting[]>(settings.pricing.repairIssues);
  const [customDevices, setCustomDevices] = useState<DeviceCatalogItem[]>(settings.pricing.customDevices);
  const [devicePricing, setDevicePricing] = useState<DevicePricingSetting[]>(settings.pricing.devicePricing);
  const [devices, setDevices] = useState<DeviceCatalogItem[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [selectedBrand, setSelectedBrand] = useState('');
  const [selectedCategory, setSelectedCategory] = useState(DEVICE_CATEGORIES[0].id);
  const [selectorTouched, setSelectorTouched] = useState(false);
  const [showNewDevice, setShowNewDevice] = useState(false);
  const [busy, setBusy] = useState(false);
  const [rateBusy, setRateBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newDevice, setNewDevice] = useState<{
    brand: string;
    category: string;
    model: string;
    series: string;
    releaseYear: number;
    partsProfile: string;
  }>({
    brand: '',
    category: DEVICE_CATEGORIES[0].id,
    model: '',
    series: '',
    releaseYear: new Date().getFullYear(),
    partsProfile: 'stocked',
  });

  useEffect(() => {
    let alive = true;
    Promise.all(DEVICE_CATEGORIES.map((category) => api.listDevices({ category: category.id, limit: '500' })))
      .then((responses) => {
        if (!alive) return;
        const merged = responses.flatMap((res) => res.items);
        setDevices(merged);
        setSelectedDeviceId((current) => {
          if (current || !merged[0]) return current;
          setSelectedBrand(merged[0].brand);
          setSelectedCategory(merged[0].category);
          return merged[0].id;
        });
      })
      .catch(() => undefined);
    return () => { alive = false; };
  }, []);

  const allSelectableDevices = useMemo(() => {
    const bySignature = new Map<string, DeviceCatalogItem>();
    [...devices, ...customDevices].forEach((device) => {
      const signature = deviceSignature(device);
      if (!bySignature.has(signature)) bySignature.set(signature, device);
    });
    return Array.from(bySignature.values());
  }, [customDevices, devices]);

  const selectedDevice = useMemo(
    () => allSelectableDevices.find((device) => device.id === selectedDeviceId),
    [allSelectableDevices, selectedDeviceId],
  );

  const brandOptions = useMemo(() => {
    const brands = Array.from(new Set(allSelectableDevices.map((device) => device.brand))).sort();
    return brands.map((brand) => ({ value: brand, label: brand }));
  }, [allSelectableDevices]);
  const categoryOptions = useMemo(() => DEVICE_CATEGORIES.map((category) => ({ value: category.id, label: category.label })), []);
  const filteredModelOptions = useMemo(
    () => allSelectableDevices
      .filter((device) => device.brand === selectedBrand && device.category === selectedCategory)
      .map((device) => ({
        value: device.id,
        label: device.model,
        sub: `${device.partsProfile}${device.custom ? ' · manual' : ''}`,
      })),
    [allSelectableDevices, selectedBrand, selectedCategory],
  );
  const partsOptions = useMemo(() => PARTS_PROFILES.map((profile) => ({ value: profile, label: profile })), []);

  useEffect(() => {
    if (selectorTouched) return;
    if (!selectedDevice) return;
    setSelectedBrand(selectedDevice.brand);
    setSelectedCategory(selectedDevice.category);
  }, [selectedDevice, selectorTouched]);

  useEffect(() => {
    if (!selectedBrand && brandOptions[0]) {
      setSelectedBrand(brandOptions[0].value);
      return;
    }
    if (!filteredModelOptions.length) {
      setSelectedDeviceId('');
      return;
    }
    if (!filteredModelOptions.some((option) => option.value === selectedDeviceId)) {
      setSelectedDeviceId(filteredModelOptions[0].value);
    }
  }, [brandOptions, filteredModelOptions, selectedBrand, selectedDeviceId]);

  const handleBrandSelect = (brand: string) => {
    setSelectorTouched(true);
    setSelectedBrand(brand);
    const next = allSelectableDevices.find((device) => device.brand === brand && device.category === selectedCategory)
      ?? allSelectableDevices.find((device) => device.brand === brand);
    if (next) {
      setSelectedCategory(next.category);
      setSelectedDeviceId(next.id);
    } else {
      setSelectedDeviceId('');
    }
  };

  const handleCategorySelect = (category: string) => {
    setSelectorTouched(true);
    setSelectedCategory(category);
    const next = allSelectableDevices.find((device) => device.brand === selectedBrand && device.category === category);
    setSelectedDeviceId(next?.id ?? '');
  };

  const rangeFor = (issueId: string) =>
    devicePricing.find((entry) => entry.deviceId === selectedDeviceId && entry.issueId === issueId);

  const issueById = (issueId: string) => issues.find((issue) => issue.id === issueId);
  const toUsd = (tryAmount: number) => Math.round((tryAmount / usdTryRate) * 100) / 100;
  const toTry = (usdAmount: number) => Math.round(usdAmount * usdTryRate);
  const formatRate = (rate: number) => `₺${rate.toLocaleString('tr-TR', {
    minimumFractionDigits: 4,
    maximumFractionDigits: 4,
  })}`;

  useEffect(() => {
    setDevicePricing((prev) => prev.map((entry) => ({
      ...entry,
      minPriceUsd: toUsd(entry.minPriceTry),
      maxPriceUsd: toUsd(entry.maxPriceTry),
      rateUsdTry: usdTryRate,
      rateUpdatedAt,
    })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [usdTryRate, rateUpdatedAt]);

  const updateDeviceRange = (issueId: string, patch: Partial<DevicePricingSetting>) => {
    if (!selectedDeviceId) return;
    setDevicePricing((prev) => {
      const existing = prev.find((entry) => entry.deviceId === selectedDeviceId && entry.issueId === issueId);
      const issue = issueById(issueId);
      const defaultTry = Number(issue?.basePriceTry ?? 0);
      const next: DevicePricingSetting = {
        id: `${selectedDeviceId}:${issueId}`,
        deviceId: selectedDeviceId,
        issueId,
        minPriceTry: existing?.minPriceTry ?? defaultTry,
        maxPriceTry: existing?.maxPriceTry ?? defaultTry,
        minPriceUsd: existing?.minPriceUsd ?? toUsd(existing?.minPriceTry ?? defaultTry),
        maxPriceUsd: existing?.maxPriceUsd ?? toUsd(existing?.maxPriceTry ?? defaultTry),
        minutes: existing?.minutes ?? issue?.baseMinutes ?? 0,
        rateUsdTry: usdTryRate,
        rateUpdatedAt,
        active: true,
        ...existing,
        ...patch,
      };
      return [next, ...prev.filter((entry) => !(entry.deviceId === selectedDeviceId && entry.issueId === issueId))];
    });
  };

  const updateTryRange = (issueId: string, patch: Partial<Pick<DevicePricingSetting, 'minPriceTry' | 'maxPriceTry'>>) => {
    const next: Partial<DevicePricingSetting> = { ...patch, rateUsdTry: usdTryRate, rateUpdatedAt };
    if (typeof patch.minPriceTry === 'number') next.minPriceUsd = toUsd(patch.minPriceTry);
    if (typeof patch.maxPriceTry === 'number') next.maxPriceUsd = toUsd(patch.maxPriceTry);
    updateDeviceRange(issueId, next);
  };

  const updateUsdRange = (issueId: string, patch: Partial<Pick<DevicePricingSetting, 'minPriceUsd' | 'maxPriceUsd'>>) => {
    const next: Partial<DevicePricingSetting> = { ...patch, rateUsdTry: usdTryRate, rateUpdatedAt };
    if (typeof patch.minPriceUsd === 'number') next.minPriceTry = toTry(patch.minPriceUsd);
    if (typeof patch.maxPriceUsd === 'number') next.maxPriceTry = toTry(patch.maxPriceUsd);
    updateDeviceRange(issueId, next);
  };

  const addCustomDevice = () => {
    if (!newDevice.brand.trim() || !newDevice.model.trim()) return;
    const id = `custom:${newDevice.brand.toLowerCase()}-${newDevice.model.toLowerCase()}`.replace(/[^a-z0-9:]+/g, '-');
    const device: DeviceCatalogItem = {
      id,
      brand: newDevice.brand.trim(),
      model: newDevice.model.trim(),
      category: newDevice.category,
      series: newDevice.series.trim() || newDevice.brand.trim(),
      releaseYear: Number(newDevice.releaseYear),
      turkeyMarketStatus: 'current',
      aliases: [],
      repairTier: 'standard',
      partsProfile: newDevice.partsProfile,
      custom: true,
    };
    setCustomDevices((prev) => [device, ...prev.filter((item) => item.id !== id)]);
    setSelectedDeviceId(id);
    setShowNewDevice(false);
    setNewDevice((prev) => ({ ...prev, model: '', series: device.brand }));
  };

  const handleRefreshRate = async () => {
    setRateBusy(true);
    try {
      await refreshRate();
    } finally {
      window.setTimeout(() => setRateBusy(false), 450);
    }
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const pricedDeviceIds = new Set(devicePricing.map((entry) => entry.deviceId));
      if (selectedDeviceId) pricedDeviceIds.add(selectedDeviceId);
      const storefrontDevicesToPersist = allSelectableDevices.filter(
        (device) => device.id.startsWith('storefront:') && pricedDeviceIds.has(device.id),
      );
      const customById = new Map<string, DeviceCatalogItem>();
      [...customDevices, ...storefrontDevicesToPersist].forEach((device) => {
        customById.set(device.id, { ...device, custom: true });
      });
      const nextCustomDevices = Array.from(customById.values());
      const next = await api.updatePricing({ repairIssues: issues, customDevices: nextCustomDevices, devicePricing });
      setCustomDevices(next.pricing.customDevices);
      onSettings(next);
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save pricing.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-5">
      <div className="animate-slide-up-fade flex flex-wrap items-center justify-between gap-3">
        <div>
          <SectionLabel>Pricing</SectionLabel>
          <h2 className="mt-1 text-2xl font-display font-bold">Services, models & ranges</h2>
          <p className="text-sm text-on-surface-variant">Set default repair prices, add manual devices, and override price ranges per model.</p>
        </div>
        <Button onClick={save} disabled={busy}><Save className="h-4 w-4" /> {t('savePricing')}</Button>
      </div>

      <Card className="relative overflow-visible p-5">
        <span className="absolute inset-x-5 top-0 h-[3px] rounded-b-full bg-primary/45" />
        <div className="flex flex-col gap-3 pt-1 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <SectionLabel>Choose model first</SectionLabel>
            <h3 className="mt-1 font-bold">Select brand, device type, and model</h3>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <button
              type="button"
              onClick={handleRefreshRate}
              disabled={rateBusy}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-outline-variant bg-surface px-3 text-xs font-semibold text-on-surface-variant transition-all hover:border-primary hover:text-primary-text disabled:opacity-70"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${rateBusy ? 'animate-spin text-primary-text' : ''}`} />
              <span>1 USD = {formatRate(usdTryRate)}</span>
            </button>
            <Button variant="outline" onClick={() => setShowNewDevice((v) => !v)}>
              <Plus className="h-4 w-4" /> {showNewDevice ? t('hideDeviceForm') : t('addNewDevice')}
            </Button>
          </div>
        </div>
        {rateError && <p className="mt-2 text-xs font-semibold text-warning">{t('rateFallback')}</p>}
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          <label className="grid gap-1">
            <span className="text-xs font-semibold text-on-surface-variant">Brand</span>
            <DashboardSelect value={selectedBrand} onChange={handleBrandSelect} options={brandOptions} />
          </label>
          <label className="grid gap-1">
            <span className="text-xs font-semibold text-on-surface-variant">Device type</span>
            <DashboardSelect value={selectedCategory} onChange={handleCategorySelect} options={categoryOptions} />
          </label>
          <label className="grid gap-1">
            <span className="text-xs font-semibold text-on-surface-variant">Model</span>
            <DashboardSelect
              value={selectedDeviceId}
              onChange={(value) => {
                setSelectorTouched(false);
                setSelectedDeviceId(value);
              }}
              options={filteredModelOptions.length ? filteredModelOptions : [{ value: '', label: 'No model found', sub: 'Add a manual device below' }]}
            />
          </label>
        </div>
        {showNewDevice && (
          <div className="mt-4 rounded-lg border border-outline-variant bg-surface-container-low p-4">
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
              <label className="grid gap-1">
                <span className="text-xs font-semibold text-on-surface-variant">Brand</span>
                <DashboardSelect
                  value={newDevice.brand}
                  onChange={(value) => setNewDevice((prev) => ({ ...prev, brand: value, series: value }))}
                  options={brandOptions}
                />
              </label>
              <label className="grid gap-1">
                <span className="text-xs font-semibold text-on-surface-variant">Type</span>
                <DashboardSelect
                  value={newDevice.category}
                  onChange={(value) => setNewDevice((prev) => ({ ...prev, category: value }))}
                  options={categoryOptions}
                />
              </label>
              <label className="grid gap-1 md:col-span-2">
                <span className="text-xs font-semibold text-on-surface-variant">Model</span>
                <input value={newDevice.model} onChange={(e) => setNewDevice((prev) => ({ ...prev, model: e.target.value }))} placeholder="Model name" className="h-9 rounded-md border border-outline-variant bg-surface px-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/30" />
              </label>
              <label className="grid gap-1">
                <span className="text-xs font-semibold text-on-surface-variant">Year</span>
                <input type="number" value={newDevice.releaseYear} onChange={(e) => setNewDevice((prev) => ({ ...prev, releaseYear: Number(e.target.value) }))} className="h-9 rounded-md border border-outline-variant bg-surface px-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/30" />
              </label>
              <label className="grid gap-1">
                <span className="text-xs font-semibold text-on-surface-variant">Parts</span>
                <DashboardSelect
                  value={newDevice.partsProfile}
                  onChange={(value) => setNewDevice((prev) => ({ ...prev, partsProfile: value }))}
                  options={partsOptions}
                />
              </label>
              <Button variant="outline" onClick={addCustomDevice} className="h-11 self-end">
                <Plus className="h-4 w-4" /> {t('addModel')}
              </Button>
            </div>
          </div>
        )}
        {selectedDevice && (
          <div className="mt-3 rounded-md bg-primary-container p-3 text-sm">
            <p className="font-semibold text-on-background">{selectedDevice.brand} {selectedDevice.model}</p>
            <p className="text-xs text-on-surface-variant">{selectedDevice.category} · {selectedDevice.partsProfile}</p>
          </div>
        )}
        <SaveState error={error} saved={saved} />
      </Card>

      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <SectionLabel>{t('serviceRanges')}</SectionLabel>
            <h3 className="mt-1 font-bold">{selectedDevice ? `${selectedDevice.brand} ${selectedDevice.model}` : 'Select a model'}</h3>
          </div>
          <Smartphone className="h-5 w-5 text-primary-text" />
        </div>
        <div className="mt-4 grid gap-3">
          {!selectedDevice && <p className="text-sm text-on-surface-variant">Choose a model to edit service prices.</p>}
          {selectedDevice && issues.map((issue) => {
            const entry = rangeFor(issue.id);
            const minTry = entry?.minPriceTry ?? '';
            const maxTry = entry?.maxPriceTry ?? '';
            const minUsd = entry?.minPriceUsd ?? (entry?.minPriceTry ? toUsd(entry.minPriceTry) : '');
            const maxUsd = entry?.maxPriceUsd ?? (entry?.maxPriceTry ? toUsd(entry.maxPriceTry) : '');
            return (
              <div key={issue.id} className="group rounded-xl border border-outline-variant bg-surface p-3 shadow-[0_8px_22px_rgba(15,23,42,0.04)] transition-all hover:border-primary/45 hover:shadow-[0_14px_32px_rgba(15,23,42,0.07)]">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-surface-container-low px-3 py-2.5">
                  <div className="flex min-w-0 items-start gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-container text-primary-text">
                      <Wrench className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold text-on-background">{issue.name}</p>
                        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                          entry
                            ? 'border-primary/25 bg-primary/10 text-primary-text'
                            : 'border-outline-variant bg-surface text-on-surface-variant'
                        }`}>
                          {entry ? 'Custom range' : 'Default'}
                        </span>
                      </div>
                      <p className="mt-1 text-sm text-on-surface-variant">
                        {formatAmount(issue.basePriceTry, 'TRY')} · ${toUsd(issue.basePriceTry).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} · {issue.baseMinutes} min
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => setDevicePricing((prev) => prev.filter((item) => !(item.deviceId === selectedDeviceId && item.issueId === issue.id)))}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-outline-variant bg-surface text-error transition-all hover:border-error/60 hover:bg-error-container/60 disabled:cursor-not-allowed disabled:text-error/30 disabled:hover:border-outline-variant disabled:hover:bg-surface"
                    disabled={!entry}
                    aria-label="Remove service range"
                    title="Remove custom range"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                <div className="grid gap-x-3 gap-y-3 sm:grid-cols-2 xl:grid-cols-5">
                  <label className="grid gap-1">
                    <span className="text-xs font-semibold text-on-surface-variant">{t('minTry')}</span>
                    <input type="number" value={minTry} onChange={(e) => updateTryRange(issue.id, { minPriceTry: Number(e.target.value) })} placeholder="TRY" className="h-10 rounded-lg border border-outline-variant bg-surface-container-lowest px-3 text-sm outline-none transition-all hover:border-outline focus:border-primary focus:bg-surface focus:ring-2 focus:ring-primary/25" />
                  </label>
                  <label className="grid gap-1">
                    <span className="text-xs font-semibold text-on-surface-variant">{t('maxTry')}</span>
                    <input type="number" value={maxTry} onChange={(e) => updateTryRange(issue.id, { maxPriceTry: Number(e.target.value) })} placeholder="TRY" className="h-10 rounded-lg border border-outline-variant bg-surface-container-lowest px-3 text-sm outline-none transition-all hover:border-outline focus:border-primary focus:bg-surface focus:ring-2 focus:ring-primary/25" />
                  </label>
                  <label className="grid gap-1">
                    <span className="text-xs font-semibold text-on-surface-variant">{t('minUsd')}</span>
                    <input type="number" value={minUsd} onChange={(e) => updateUsdRange(issue.id, { minPriceUsd: Number(e.target.value) })} placeholder="USD" className="h-10 rounded-lg border border-outline-variant bg-surface-container-lowest px-3 text-sm outline-none transition-all hover:border-outline focus:border-primary focus:bg-surface focus:ring-2 focus:ring-primary/25" />
                  </label>
                  <label className="grid gap-1">
                    <span className="text-xs font-semibold text-on-surface-variant">{t('maxUsd')}</span>
                    <input type="number" value={maxUsd} onChange={(e) => updateUsdRange(issue.id, { maxPriceUsd: Number(e.target.value) })} placeholder="USD" className="h-10 rounded-lg border border-outline-variant bg-surface-container-lowest px-3 text-sm outline-none transition-all hover:border-outline focus:border-primary focus:bg-surface focus:ring-2 focus:ring-primary/25" />
                  </label>
                  <label className="grid gap-1">
                    <span className="text-xs font-semibold text-on-surface-variant">{t('durationMinutes')}</span>
                    <input type="number" value={entry?.minutes ?? ''} onChange={(e) => updateDeviceRange(issue.id, { minutes: Number(e.target.value) })} placeholder={`${issue.baseMinutes}`} className="h-10 rounded-lg border border-outline-variant bg-surface-container-lowest px-3 text-sm outline-none transition-all hover:border-outline focus:border-primary focus:bg-surface focus:ring-2 focus:ring-primary/25" />
                  </label>
                </div>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
};
