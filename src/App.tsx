import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Compass,
  Hand,
  Layers,
  MapPin,
  Navigation,
  Orbit,
  Pause,
  Plane,
  Play,
  Plus,
  Radio,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { AirspaceViewport } from './components/AirspaceViewport';
import { VerticalProfile } from './components/VerticalProfile';
import { buildSampleFlightPlan, SAMPLE_AIRPORTS } from './data/sampleAirports';
import {
  fetchAirspaceForAirport,
  fetchRunwaysForAirport,
  searchAirports,
} from './services/aviationData';
import {
  AIRSPACE_COLORS,
  AIRSPACE_LABELS,
  type Airport,
  type AirspaceVolume,
  type BasemapType,
  type LayerVisibility,
  type Waypoint,
} from './types/airspace';
import { analyzeFlightConflicts } from './utils/geo';

export default function App() {
  const [airport, setAirport] = useState<Airport>(SAMPLE_AIRPORTS[0]);
  const [airspaces, setAirspaces] = useState<AirspaceVolume[]>([]);
  const [dataSourceLabel, setDataSourceLabel] = useState<string>('Loading...');
  const [preferLive, setPreferLive] = useState<boolean>(true);
  const [loadingAirspace, setLoadingAirspace] = useState<boolean>(false);

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [searchResults, setSearchResults] = useState<Airport[]>([]);
  const [showDropdown, setShowDropdown] = useState<boolean>(false);

  const [waypoints, setWaypoints] = useState<Waypoint[]>(() =>
    buildSampleFlightPlan(SAMPLE_AIRPORTS[0])
  );
  const [plotMode, setPlotMode] = useState<boolean>(false);
  const [navMode, setNavMode] = useState<'orbit' | 'pan'>('orbit');
  const [plotAltFt, setPlotAltFt] = useState<number>(4500);
  const [verticalExaggeration, setVerticalExaggeration] = useState<number>(4);
  const [selectedAirspace, setSelectedAirspace] = useState<AirspaceVolume | null>(null);
  const [cameraPreset, setCameraPreset] = useState<{
    id: number;
    type: '3d' | 'top' | 'side';
  } | null>(null);

  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playbackProgress, setPlaybackProgress] = useState<number>(0);

  const [basemap, setBasemap] = useState<BasemapType>('vfrmap');
  const [visibility, setVisibility] = useState<LayerVisibility>({
    classB: true,
    classC: true,
    classD: true,
    classE: false,
    moa: true,
    restricted: true,
    prohibited: true,
    warning: true,
    tfr: true,
    terrain: true,
    mapTiles: true,
    runways: true,
    rings: true,
  });
  const [disregardMoa, setDisregardMoa] = useState<boolean>(false);
  const [showCommsModal, setShowCommsModal] = useState<boolean>(false);

  // Load airspace & runways whenever airport or preferLive changes
  useEffect(() => {
    let cancelled = false;
    setLoadingAirspace(true);
    setSelectedAirspace(null);

    Promise.all([
      fetchAirspaceForAirport(airport, 35, preferLive),
      fetchRunwaysForAirport(airport),
    ]).then(([airRes, runways]) => {
      if (cancelled) return;
      setAirspaces(airRes.volumes);
      setDataSourceLabel(airRes.sourceLabel);
      if (runways.length > 0 && airport.runways.length === 0) {
        setAirport((prev) => (prev.icao === airport.icao ? { ...prev, runways } : prev));
      }
      setLoadingAirspace(false);
    });

    return () => {
      cancelled = true;
    };
  }, [airport.icao, preferLive]);

  // Debounced airport search
  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const results = await searchAirports(searchQuery);
      if (!cancelled) setSearchResults(results);
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchQuery]);

  // Flight playback animation
  useEffect(() => {
    if (!isPlaying || waypoints.length < 2) return;
    let rafId = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      setPlaybackProgress((prev) => {
        const next = prev + dt * 0.08;
        return next >= 1 ? 0 : next;
      });
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, waypoints.length]);

  const activeAirspaces = useMemo(
    () =>
      airspaces.filter(
        (v) =>
          v.airspaceClass !== 'E' &&
          (!disregardMoa || v.airspaceClass !== 'MOA')
      ),
    [airspaces, disregardMoa]
  );

  const { totalDistNm, conflicts, excursions, samples } = useMemo(
    () => analyzeFlightConflicts(waypoints, activeAirspaces),
    [waypoints, activeAirspaces]
  );

  const orderedComms = useMemo(
    () =>
      [...conflicts].sort((a, b) => a.entryDistNm - b.entryDistNm),
    [conflicts]
  );

  const conflictIds = useMemo(
    () => new Set(conflicts.map((c) => c.airspaceId)),
    [conflicts]
  );

  const handleSelectAirport = (ap: Airport) => {
    setAirport(ap);
    setWaypoints(buildSampleFlightPlan(ap));
    setPlaybackProgress(0);
    setIsPlaying(false);
    setShowDropdown(false);
    setSearchQuery('');
  };

  const handleAddWaypoint = (lat: number, lon: number, altFt: number) => {
    setWaypoints((prev) => [
      ...prev,
      {
        id: `wp-${Date.now()}-${prev.length + 1}`,
        name: `WP${prev.length + 1}`,
        lat,
        lon,
        altFt,
      },
    ]);
  };

  const handleUpdateWaypointAlt = (id: string, altFt: number) => {
    setWaypoints((prev) =>
      prev.map((w) => (w.id === id ? { ...w, altFt: Math.max(0, altFt) } : w))
    );
  };

  const handleDeleteWaypoint = (id: string) => {
    setWaypoints((prev) => prev.filter((w) => w.id !== id));
  };

  const toggleLayer = (key: keyof LayerVisibility) => {
    setVisibility((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#060b14] text-slate-100">
      {/* Top Bar */}
      <header className="z-20 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/90 bg-slate-950/95 px-4 py-2.5 backdrop-blur">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-500/15 text-sky-400">
            <Compass className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-sm font-semibold tracking-tight text-slate-100">
              Airspace 3D
            </h1>
            <p className="text-[11px] text-slate-400">
              {airport.icao} · {airport.name} ({airport.elevationFt.toLocaleString()}&apos; MSL)
            </p>
          </div>
        </div>

        {/* Airport Search Input */}
        <div className="relative w-72">
          <div className="flex items-center rounded-lg border border-slate-700/80 bg-slate-900 px-2.5 py-1.5 focus-within:border-sky-500">
            <Search className="mr-2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onFocus={() => setShowDropdown(true)}
              onBlur={() => window.setTimeout(() => setShowDropdown(false), 180)}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setShowDropdown(true);
              }}
              placeholder="Center airport (KORD, KDEN, LAX...)"
              className="w-full bg-transparent text-xs text-slate-100 placeholder-slate-500 outline-none"
            />
          </div>
          {showDropdown && searchResults.length > 0 && (
            <div className="absolute left-0 right-0 top-full z-30 mt-1 max-h-64 overflow-y-auto rounded-lg border border-slate-700 bg-slate-900 py-1 shadow-xl">
              {searchResults.map((ap) => (
                <button
                  key={ap.icao}
                  type="button"
                  onMouseDown={() => handleSelectAirport(ap)}
                  className="flex w-full items-center justify-between px-3 py-2 text-left text-xs hover:bg-slate-800"
                >
                  <div>
                    <span className="font-mono font-semibold text-sky-400">
                      {ap.icao}
                    </span>
                    <span className="ml-2 text-slate-200">{ap.name}</span>
                  </div>
                  <span className="text-[10px] text-slate-400">{ap.city}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Camera & Data Controls */}
        <div className="flex items-center gap-3 text-xs">
          <button
            type="button"
            onClick={() => setPreferLive((v) => !v)}
            className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition ${
              preferLive
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                : 'border-slate-700 bg-slate-900 text-slate-300'
            }`}
            title="Toggle between live FAA ArcGIS airspace data and built-in sample data"
          >
            {loadingAirspace ? 'Loading...' : dataSourceLabel}
          </button>

          <div className="flex items-center gap-1 rounded-md border border-slate-800 bg-slate-900 p-0.5">
            <button
              type="button"
              onClick={() => {
                setNavMode('orbit');
                setPlotMode(false);
              }}
              className={`flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition ${
                navMode === 'orbit' && !plotMode
                  ? 'bg-sky-500/25 text-sky-300'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
              title="Left-drag orbits the 3D view"
            >
              <Orbit className="h-3.5 w-3.5" />
              Orbit
            </button>
            <button
              type="button"
              onClick={() => {
                setNavMode('pan');
                setPlotMode(false);
              }}
              className={`flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition ${
                navMode === 'pan' && !plotMode
                  ? 'bg-sky-500/25 text-sky-300'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
              title="Left-drag pans horizontally across the map"
            >
              <Hand className="h-3.5 w-3.5" />
              Pan
            </button>
          </div>

          <div className="flex items-center gap-1 rounded-md border border-slate-800 bg-slate-900 p-0.5">
            {(['3d', 'top', 'side'] as const).map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setCameraPreset({ id: Date.now(), type: preset })}
                className="rounded px-2 py-1 text-[11px] font-medium uppercase text-slate-300 hover:bg-slate-800 hover:text-white"
              >
                {preset}
              </button>
            ))}
          </div>

          <label className="flex items-center gap-2 text-[11px] text-slate-400">
            <span>Z-Scale {verticalExaggeration}x</span>
            <input
              type="range"
              min={1}
              max={8}
              step={0.5}
              value={verticalExaggeration}
              onChange={(e) => setVerticalExaggeration(Number(e.target.value))}
              className="w-20 accent-sky-400"
            />
          </label>
        </div>
      </header>

      {/* Main Content */}
      <div className="relative flex min-h-0 flex-1">
        {/* Left Sidebar: Layers & Inspector */}
        <aside className="z-10 flex w-64 flex-col gap-3 overflow-y-auto border-r border-slate-800/90 bg-slate-950/90 p-3 backdrop-blur">
          <div>
            <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
              <Layers className="h-3.5 w-3.5 text-sky-400" />
              <span>Airspace & Map Layers</span>
            </div>
            <div className="space-y-1.5 text-xs">
              {(
                [
                  ['classB', 'Class B', AIRSPACE_COLORS.B],
                  ['classC', 'Class C', AIRSPACE_COLORS.C],
                  ['classD', 'Class D', AIRSPACE_COLORS.D],
                  ['classE', 'Class E', AIRSPACE_COLORS.E],
                  ['moa', 'MOA', AIRSPACE_COLORS.MOA],
                  ['restricted', 'Restricted', AIRSPACE_COLORS.RESTRICTED],
                  ['prohibited', 'Prohibited', AIRSPACE_COLORS.PROHIBITED],
                  ['warning', 'Warning', AIRSPACE_COLORS.WARNING],
                  ['tfr', 'TFR', AIRSPACE_COLORS.TFR],
                  ['terrain', '3D Terrain Relief', '#64748b'],
                  ['mapTiles', 'Ground Map Tiles', '#64748b'],
                  ['runways', 'Airport & Runways', '#e2e8f0'],
                  ['rings', '5/10/20/30 NM Rings', '#38bdf8'],
                ] as [keyof LayerVisibility, string, string][]
              ).map(([key, label, color]) => (
                <label
                  key={key}
                  className="flex cursor-pointer items-center justify-between rounded-md px-2 py-1 hover:bg-slate-900"
                >
                  <span className="flex items-center gap-2 text-slate-300">
                    <span
                      className="h-2.5 w-2.5 rounded-sm"
                      style={{ backgroundColor: color }}
                    />
                    {label}
                  </span>
                  <input
                    type="checkbox"
                    checked={visibility[key]}
                    onChange={() => toggleLayer(key)}
                    className="accent-sky-400"
                  />
                </label>
              ))}
              <label className="flex cursor-pointer items-center justify-between rounded-md px-2 py-1 hover:bg-slate-900">
                <span className="flex items-center gap-2 text-amber-300">
                  <span className="h-2.5 w-2.5 rounded-sm border border-amber-400/70 bg-amber-400/20" />
                  Disregard MOA
                </span>
                <input
                  type="checkbox"
                  checked={disregardMoa}
                  onChange={() => setDisregardMoa((v) => !v)}
                  className="accent-amber-400"
                />
              </label>
            </div>
            <div className="mt-2.5">
              <div className="mb-1 text-[11px] font-medium text-slate-400">Basemap</div>
              <div className="flex gap-1 rounded-md border border-slate-800 bg-slate-900 p-0.5">
                {(
                  [
                    ['vfrmap', 'VFRMap'],
                    ['osm', 'OSM'],
                    ['dark', 'Dark'],
                  ] as [BasemapType, string][]
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setBasemap(id)}
                    className={`flex-1 rounded px-1.5 py-1 text-[11px] font-medium transition ${
                      basemap === id
                        ? 'bg-sky-500/25 text-sky-300'
                        : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {selectedAirspace && (
            <div className="rounded-lg border border-slate-700/80 bg-slate-900/90 p-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-100">
                  {selectedAirspace.name}
                </span>
                <span
                  className="rounded px-1.5 py-0.5 text-[10px] font-semibold text-slate-950"
                  style={{
                    backgroundColor:
                      AIRSPACE_COLORS[selectedAirspace.airspaceClass],
                  }}
                >
                  {AIRSPACE_LABELS[selectedAirspace.airspaceClass]}
                </span>
              </div>
              <div className="mt-1.5 space-y-0.5 font-mono text-[11px] text-slate-400">
                <div>Floor: {selectedAirspace.floorLabel} MSL</div>
                <div>Ceiling: {selectedAirspace.ceilingLabel} MSL</div>
                <div>Source: {selectedAirspace.source}</div>
              </div>
              {conflictIds.has(selectedAirspace.id) && (
                <div className="mt-2 flex items-center gap-1.5 rounded bg-rose-500/15 px-2 py-1 text-[11px] text-rose-300">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  <span>Proposed flight enters this volume</span>
                </div>
              )}
            </div>
          )}

          <div className="mt-auto rounded-lg border border-slate-800 bg-slate-900/60 p-2.5 text-[11px] text-slate-400">
            <div className="font-semibold text-slate-300">Controls</div>
            <ul className="mt-1 space-y-0.5">
              <li>• Left-drag: {navMode === 'pan' ? 'Pan map' : 'Orbit 3D view'}</li>
              <li>• Right-drag: {navMode === 'pan' ? 'Orbit 3D view' : 'Pan map'}</li>
              <li>• Scroll: Zoom</li>
              <li>• Shift+Click (or Plot Mode): Add waypoint</li>
            </ul>
          </div>
        </aside>

        {/* Center 3D Viewport + Bottom Vertical Profile */}
        <main className="flex min-w-0 flex-1 flex-col">
          <div className="relative min-h-0 flex-1">
            <AirspaceViewport
              airport={airport}
              airspaces={airspaces}
              waypoints={waypoints}
              conflictIds={conflictIds}
              excursions={excursions}
              visibility={visibility}
              disregardMoa={disregardMoa}
              basemap={basemap}
              verticalExaggeration={verticalExaggeration}
              navMode={navMode}
              plotMode={plotMode}
              plotAltFt={plotAltFt}
              selectedAirspaceId={selectedAirspace?.id ?? null}
              playbackProgress={playbackProgress}
              onSelectAirspace={setSelectedAirspace}
              onAddWaypoint={handleAddWaypoint}
              cameraPreset={cameraPreset}
            />
          </div>

          <VerticalProfile
            waypoints={waypoints}
            samples={samples}
            conflicts={conflicts}
            excursions={excursions}
            totalDistNm={totalDistNm}
            playbackProgress={playbackProgress}
            elevationFt={airport.elevationFt}
          />
        </main>

        {/* Right Sidebar: Proposed Flight Planner */}
        <aside className="z-10 flex w-96 flex-col gap-3 overflow-y-auto border-l border-slate-800/90 bg-slate-950/90 p-3 backdrop-blur">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
              <Navigation className="h-3.5 w-3.5 text-yellow-400" />
              <span>Proposed Flight</span>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setWaypoints(buildSampleFlightPlan(airport))}
                className="rounded border border-slate-700 px-2 py-0.5 text-[11px] text-slate-300 hover:bg-slate-800"
              >
                Sample
              </button>
              <button
                type="button"
                onClick={() => {
                  setWaypoints([]);
                  setIsPlaying(false);
                  setPlaybackProgress(0);
                }}
                className="rounded border border-slate-700 px-2 py-0.5 text-[11px] text-slate-300 hover:bg-slate-800"
              >
                Clear
              </button>
            </div>
          </div>

          {/* Click-to-Plot Controls */}
          <div className="rounded-lg border border-slate-800 bg-slate-900/80 p-2.5">
            <button
              type="button"
              onClick={() => setPlotMode((v) => !v)}
              className={`flex w-full items-center justify-center gap-2 rounded-md px-3 py-2 text-xs font-semibold transition ${
                plotMode
                  ? 'bg-sky-500 text-slate-950 shadow-md shadow-sky-500/25'
                  : 'border border-sky-500/40 bg-sky-500/10 text-sky-300 hover:bg-sky-500/20'
              }`}
            >
              <Plus className="h-4 w-4" />
              {plotMode ? 'Plotting Active (Click 3D Map)' : 'Click-to-Plot Waypoints'}
            </button>

            <div className="mt-2.5">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>New Waypoint Alt</span>
                <span className="font-mono font-semibold text-sky-300">
                  {plotAltFt.toLocaleString()}&apos; MSL
                </span>
              </div>
              <input
                type="range"
                min={500}
                max={18000}
                step={500}
                value={plotAltFt}
                onChange={(e) => setPlotAltFt(Number(e.target.value))}
                className="mt-1 w-full accent-sky-400"
              />
              <div className="mt-1.5 flex gap-1">
                {[2500, 4500, 7500, 10500].map((alt) => (
                  <button
                    key={alt}
                    type="button"
                    onClick={() => setPlotAltFt(alt)}
                    className={`flex-1 rounded px-1.5 py-0.5 font-mono text-[10px] ${
                      plotAltFt === alt
                        ? 'bg-sky-500/30 text-sky-200'
                        : 'bg-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {alt / 1000}k
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Flight Simulation Scrubber */}
          {waypoints.length >= 2 && (
            <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/70 px-2.5 py-2">
              <button
                type="button"
                onClick={() => setIsPlaying((p) => !p)}
                className="flex h-7 w-7 items-center justify-center rounded-md bg-yellow-400/20 text-yellow-300 hover:bg-yellow-400/30"
                title={isPlaying ? 'Pause flight' : 'Simulate flight'}
              >
                {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.005}
                value={playbackProgress}
                onChange={(e) => {
                  setIsPlaying(false);
                  setPlaybackProgress(Number(e.target.value));
                }}
                className="flex-1 accent-yellow-400"
              />
              <Plane className="h-3.5 w-3.5 text-yellow-400" />
            </div>
          )}

          {/* Waypoint List */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-medium text-slate-400">
              Waypoints ({waypoints.length})
            </div>
            {waypoints.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-800 p-4 text-center text-xs text-slate-500">
                Enable Click-to-Plot or Shift+Click in the 3D view to add waypoints.
              </div>
            ) : (
              waypoints.map((wp, idx) => (
                <div
                  key={wp.id}
                  className="flex items-center justify-between gap-2 rounded-md border border-slate-800/90 bg-slate-900/60 px-2.5 py-1.5 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <MapPin className="h-3 w-3 shrink-0 text-yellow-400" />
                      <span className="truncate font-mono font-semibold text-slate-200">
                        {idx + 1}. {wp.name}
                      </span>
                    </div>
                    <div className="font-mono text-[10px] text-slate-500">
                      {wp.lat.toFixed(3)}°, {wp.lon.toFixed(3)}°
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      step={500}
                      min={0}
                      max={60000}
                      value={wp.altFt}
                      onChange={(e) =>
                        handleUpdateWaypointAlt(wp.id, Number(e.target.value))
                      }
                      className="w-16 rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-right font-mono text-[11px] text-slate-200 outline-none focus:border-sky-500"
                    />
                    <span className="text-[10px] text-slate-500">ft</span>
                    <button
                      type="button"
                      onClick={() => handleDeleteWaypoint(wp.id)}
                      className="ml-1 rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-rose-400"
                      title="Remove waypoint"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Airspace Penetrations */}
          <div className="mt-auto border-t border-slate-800 pt-2.5">
            <div className="mb-1.5 flex items-center justify-between text-xs font-semibold text-slate-300">
              <span>Airspace Penetrations</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowCommsModal(true)}
                  className="flex items-center gap-1 rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-medium text-sky-300 transition hover:bg-sky-500/30"
                  title="Open chronological frequency list for this route"
                >
                  <Radio className="h-3 w-3" />
                  Comms
                </button>
                <button
                  type="button"
                  onClick={() => setDisregardMoa((v) => !v)}
                  className={`rounded px-1.5 py-0.5 text-[10px] font-medium transition ${
                    disregardMoa
                      ? 'bg-amber-500/25 text-amber-300'
                      : 'bg-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                  title="Ignore Military Operations Areas (MOA) in conflict and excursion checks"
                >
                  {disregardMoa ? 'MOA Ignored' : 'Ignore MOA'}
                </button>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    conflicts.length > 0
                      ? 'bg-rose-500/20 text-rose-300'
                      : 'bg-emerald-500/20 text-emerald-300'
                  }`}
                >
                  {conflicts.length}
                </span>
              </div>
            </div>
            <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
              {conflicts.length === 0 ? (
                <div className="text-xs text-slate-500">
                  No airspace intersections detected along current route.
                </div>
              ) : (
                conflicts.map((c) => (
                  <div
                    key={c.airspaceId}
                    className="rounded-lg border border-slate-700/80 bg-slate-900/90 p-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2 font-semibold text-slate-100">
                      <span className="leading-snug">{c.airspaceName}</span>
                      <span
                        className="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold text-slate-950"
                        style={{ backgroundColor: AIRSPACE_COLORS[c.airspaceClass] }}
                      >
                        {c.airspaceClass}
                      </span>
                    </div>
                    <div className="mt-1 font-mono text-[11px] text-slate-400">
                      {c.entryDistNm.toFixed(1)}–{c.exitDistNm.toFixed(1)} NM ·{' '}
                      {Math.round(c.floorFt).toLocaleString()}&apos;–
                      {Math.round(c.ceilingFt).toLocaleString()}&apos; MSL
                    </div>
                    {(c.controllingAgency || c.frequency) && (
                      <div className="mt-2 space-y-1 border-t border-slate-800 pt-2 text-[11px]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-400">Agency</span>
                          <span className="text-right font-medium text-sky-300">
                            {c.controllingAgency ?? 'ATC'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-400">Freq</span>
                          <span className="text-right font-mono font-semibold text-amber-300">
                            {c.frequency ?? 'See Chart Supplement'}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </aside>
      </div>

      {/* Chronological Comms / Frequencies Modal */}
      {showCommsModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
          onClick={() => setShowCommsModal(false)}
        >
          <div
            className="flex max-h-[80vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-700 bg-slate-900 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
              <div className="flex items-center gap-2.5">
                <Radio className="h-5 w-5 text-sky-400" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-100">
                    Chronological Route Frequencies
                  </h2>
                  <p className="text-xs text-slate-400">
                    {airport.icao} · {orderedComms.length} contact{orderedComms.length === 1 ? '' : 's'} along {totalDistNm.toFixed(1)} NM route
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowCommsModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="overflow-y-auto p-5">
              {orderedComms.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-700 p-8 text-center text-sm text-slate-400">
                  No controlled airspace or SUA frequencies triggered along this route.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {orderedComms.map((c, idx) => {
                    const isMonitorOnly =
                      c.airspaceClass === 'MOA' || c.airspaceClass === 'WARNING';
                    return (
                      <div
                        key={c.airspaceId}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950/70 px-4 py-3"
                      >
                        <div className="flex items-start gap-3">
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-800 font-mono text-xs font-bold text-slate-200">
                            {idx + 1}
                          </span>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-semibold text-slate-100">
                                {c.controllingAgency ?? c.airspaceName}
                              </span>
                              <span
                                className="rounded px-1.5 py-0.5 text-[10px] font-bold text-slate-950"
                                style={{
                                  backgroundColor:
                                    AIRSPACE_COLORS[c.airspaceClass],
                                }}
                              >
                                {c.airspaceClass}
                              </span>
                              <span
                                className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                                  isMonitorOnly
                                    ? 'bg-amber-500/20 text-amber-300'
                                    : 'bg-sky-500/20 text-sky-300'
                                }`}
                              >
                                {isMonitorOnly ? 'Monitor' : '2-Way Comm'}
                              </span>
                            </div>
                            <div className="mt-0.5 font-mono text-xs text-slate-400">
                              {c.airspaceName} · {c.entryDistNm.toFixed(1)}–{c.exitDistNm.toFixed(1)} NM ·{' '}
                              {Math.round(c.floorFt).toLocaleString()}&apos;–{Math.round(c.ceilingFt).toLocaleString()}&apos; MSL
                            </div>
                          </div>
                        </div>
                        <div className="font-mono text-base font-bold text-amber-300">
                          {c.frequency ?? 'See Chart Supp.'}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
