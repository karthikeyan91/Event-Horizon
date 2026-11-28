import {
  ChevronDown,
  ChevronUp,
  Compass,
  Layers,
  Orbit,
  Sparkles,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { BgmMode } from '../audio/dockingBgm';
import {
  getSolarBodyById,
  PlanetId,
  SOLAR_BODIES,
  SOLAR_SYSTEM_CAMERA_PRESETS,
  SolarSystemCameraPreset,
  SolarSystemParams,
} from '../physics/solarSystem';

export type SolarSystemDockTab = 'planets' | 'explore' | 'audio';

interface SolarSystemDockProps {
  activeTab: SolarSystemDockTab;
  onTabChange: (tab: SolarSystemDockTab) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  params: SolarSystemParams;
  onUpdateParam: <K extends keyof SolarSystemParams>(
    key: K,
    value: SolarSystemParams[K]
  ) => void;
  onSelectBody: (bodyId: PlanetId) => void;
  activeCameraId: string | null;
  onSelectCamera: (preset: SolarSystemCameraPreset) => void;
  bgmPlaying: boolean;
  bgmVolume: number;
  bgmMode: BgmMode;
  onToggleBgm: () => void;
  onBgmVolumeChange: (vol: number) => void;
  onBgmModeChange: (mode: BgmMode) => void;
}

interface SliderProps {
  id: string;
  label: string;
  valueText: string;
  value: number;
  min: number;
  max: number;
  step: number;
  accent?: 'amber' | 'cyan';
  onChange: (val: number) => void;
}

function SolarSlider({
  id,
  label,
  valueText,
  value,
  min,
  max,
  step,
  accent = 'amber',
  onChange,
}: SliderProps) {
  return (
    <div className="flex flex-col gap-1.5 min-w-0">
      <div className="flex items-center justify-between gap-2 text-xs">
        <label htmlFor={id} className="text-slate-300 font-medium truncate">
          {label}
        </label>
        <span className="font-mono tabular-nums text-slate-100 shrink-0">{valueText}</span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className={`lab-slider ${accent === 'cyan' ? 'lab-slider-cyan' : ''}`}
      />
    </div>
  );
}

const BGM_MODES: Array<{ id: BgmMode; label: string; shortLabel: string }> = [
  { id: 'docking', label: 'Docking Sequence', shortLabel: 'Docking' },
  { id: 'organ', label: 'Horizon Organ', shortLabel: 'Organ' },
  { id: 'pulse', label: 'Relativistic Tick', shortLabel: 'Tick' },
];

export function SolarSystemDock({
  activeTab,
  onTabChange,
  collapsed,
  onToggleCollapse,
  params,
  onUpdateParam,
  onSelectBody,
  activeCameraId,
  onSelectCamera,
  bgmPlaying,
  bgmVolume,
  bgmMode,
  onToggleBgm,
  onBgmVolumeChange,
  onBgmModeChange,
}: SolarSystemDockProps) {
  const focusedBody = getSolarBodyById(params.focusedBodyId);

  const tabs: Array<{
    id: SolarSystemDockTab;
    label: string;
    shortLabel: string;
    icon: typeof Sun;
  }> = [
    { id: 'planets', label: 'Planets & Orbits', shortLabel: 'Planets', icon: Orbit },
    { id: 'explore', label: 'Explore & Layers', shortLabel: 'Explore', icon: Compass },
    { id: 'audio', label: 'View & Audio', shortLabel: 'Audio', icon: Layers },
  ];

  return (
    <div className="fixed bottom-3 sm:bottom-4 left-1/2 -translate-x-1/2 z-20 w-[min(940px,95vw)] flex flex-col items-center pointer-events-none">
      <button
        type="button"
        onClick={onToggleCollapse}
        aria-expanded={!collapsed}
        aria-controls="solarsystem-control-dock"
        className="pointer-events-auto inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-t-lg bg-[#0a0f18]/94 border border-b-0 border-slate-800 text-xs font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-emerald-400"
      >
        {collapsed ? (
          <>
            <ChevronUp className="w-3.5 h-3.5 text-emerald-400" />
            <span>Show Controls</span>
          </>
        ) : (
          <>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            <span>Hide Controls</span>
          </>
        )}
      </button>

      <section
        id="solarsystem-control-dock"
        aria-label="Solar System Controls"
        className={`pointer-events-auto w-full rounded-xl bg-[#0a0f18]/94 border border-slate-800/95 shadow-2xl max-h-[46vh] sm:max-h-none overflow-y-auto ${
          collapsed ? 'hidden' : 'block'
        }`}
      >
        {/* Tab Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 pt-2.5 pb-2 border-b border-slate-800/80">
          <div
            role="tablist"
            aria-label="Solar System control categories"
            className="grid grid-cols-3 sm:flex items-center gap-1 w-full sm:w-auto"
          >
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  type="button"
                  aria-selected={isActive}
                  aria-label={tab.label}
                  onClick={() => onTabChange(tab.id)}
                  className={`inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-emerald-400 ${
                    isActive
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/40'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent hover:bg-slate-800/60'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">{tab.label}</span>
                  <span className="sm:hidden">{tab.shortLabel}</span>
                </button>
              );
            })}
          </div>

          <div className="hidden sm:flex items-center gap-2 text-xs text-slate-400 whitespace-nowrap">
            <span>Drag to orbit</span>
            <span aria-hidden="true">·</span>
            <span>Scroll to zoom</span>
            <span aria-hidden="true">·</span>
            <span>Click a body to track</span>
          </div>
        </div>

        {/* Active Tab Body */}
        <div className="p-4">
          {activeTab === 'planets' && (
            <div className="space-y-3.5">
              {/* Mode Switcher + Focused Body Summary */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-950/80 border border-slate-800">
                  <button
                    type="button"
                    aria-pressed={!params.showComet}
                    onClick={() => onUpdateParam('showComet', false)}
                    className={`px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-emerald-400 ${
                      !params.showComet
                        ? 'bg-emerald-500/18 text-emerald-300 border border-emerald-500/40'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    Standard Orbits
                  </button>
                  <button
                    type="button"
                    aria-pressed={params.showComet}
                    onClick={() => onUpdateParam('showComet', true)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-sky-400 ${
                      params.showComet
                        ? 'bg-sky-500/18 text-sky-300 border border-sky-500/40'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>Comet Flyby</span>
                  </button>
                </div>

                <div className="text-xs text-slate-400 truncate max-w-full">
                  <span
                    className="font-semibold"
                    style={{ color: focusedBody.accentHex }}
                  >
                    {focusedBody.name}
                  </span>
                  <span className="text-slate-600 mx-1.5">·</span>
                  <span>{focusedBody.summary}</span>
                </div>
              </div>

              {/* Planet Focus Selector Strip */}
              <div
                role="group"
                aria-label="Focus solar system body"
                className="grid grid-cols-3 sm:grid-cols-9 gap-1.5"
              >
                {SOLAR_BODIES.map((body) => {
                  const active = params.focusedBodyId === body.id;
                  return (
                    <button
                      key={body.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onSelectBody(body.id)}
                      className={`px-2 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap text-center cursor-pointer focus-visible:outline-2 focus-visible:outline-emerald-400 ${
                        active
                          ? 'bg-slate-800/95 border-slate-500 text-white'
                          : 'bg-slate-900/65 border-slate-800 text-slate-300 hover:border-slate-700 hover:text-white'
                      }`}
                    >
                      <span
                        className="inline-block w-1.5 h-1.5 rounded-full mr-1.5 align-middle"
                        style={{ backgroundColor: body.accentHex }}
                        aria-hidden="true"
                      />
                      <span>{body.name}</span>
                    </button>
                  );
                })}
              </div>

              {/* Sliders */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <SolarSlider
                  id="slider-solar-speed"
                  label="Orbital Time Rate"
                  valueText={`${Math.round(params.timeScaleDaysPerSec)} days/s`}
                  value={params.timeScaleDaysPerSec}
                  min={0}
                  max={120}
                  step={1}
                  accent="amber"
                  onChange={(v) => onUpdateParam('timeScaleDaysPerSec', v)}
                />
                <SolarSlider
                  id="slider-solar-scale"
                  label="Planet Visual Scale"
                  valueText={`${params.planetScale.toFixed(2)}x`}
                  value={params.planetScale}
                  min={0.6}
                  max={2.0}
                  step={0.05}
                  accent="cyan"
                  onChange={(v) => onUpdateParam('planetScale', v)}
                />
              </div>
            </div>
          )}

          {activeTab === 'explore' && (
            <div className="space-y-3.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-400">Fly To View</span>
                <div className="grid grid-cols-2 sm:flex flex-wrap items-center gap-2">
                  {SOLAR_SYSTEM_CAMERA_PRESETS.map((cam) => {
                    const active = activeCameraId === cam.id;
                    return (
                      <button
                        key={cam.id}
                        type="button"
                        onClick={() => onSelectCamera(cam)}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-emerald-400 ${
                          active
                            ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-300'
                            : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700 hover:text-white'
                        }`}
                      >
                        {cam.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-800/80">
                <button
                  type="button"
                  aria-pressed={params.showOrbits}
                  onClick={() => onUpdateParam('showOrbits', !params.showOrbits)}
                  className={`px-2.5 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-emerald-400 ${
                    params.showOrbits
                      ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-300'
                      : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Orbit Paths
                </button>
                <button
                  type="button"
                  aria-pressed={params.showLabels}
                  onClick={() => onUpdateParam('showLabels', !params.showLabels)}
                  className={`px-2.5 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-emerald-400 ${
                    params.showLabels
                      ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-300'
                      : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Planet Labels
                </button>
                <button
                  type="button"
                  aria-pressed={params.showAsteroidBelt}
                  onClick={() => onUpdateParam('showAsteroidBelt', !params.showAsteroidBelt)}
                  className={`px-2.5 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400 ${
                    params.showAsteroidBelt
                      ? 'bg-amber-500/15 border-amber-500/45 text-amber-300'
                      : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Asteroid & Kuiper Belts
                </button>
                <button
                  type="button"
                  aria-pressed={params.showComet}
                  onClick={() => onUpdateParam('showComet', !params.showComet)}
                  className={`px-2.5 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-sky-400 ${
                    params.showComet
                      ? 'bg-sky-500/15 border-sky-500/45 text-sky-300'
                      : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Halley Comet
                </button>
              </div>
            </div>
          )}

          {activeTab === 'audio' && (
            <div className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <SolarSlider
                  id="slider-solar-audio-speed"
                  label="Orbital Time Rate"
                  valueText={`${Math.round(params.timeScaleDaysPerSec)} days/s`}
                  value={params.timeScaleDaysPerSec}
                  min={0}
                  max={120}
                  step={1}
                  accent="cyan"
                  onChange={(v) => onUpdateParam('timeScaleDaysPerSec', v)}
                />
                <SolarSlider
                  id="slider-solar-bgm-volume"
                  label="Soundtrack Volume"
                  valueText={`${Math.round(bgmVolume * 100)}%`}
                  value={bgmVolume}
                  min={0}
                  max={1}
                  step={0.05}
                  accent="amber"
                  onChange={onBgmVolumeChange}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2.5 border-t border-slate-800/80">
                <button
                  type="button"
                  onClick={onToggleBgm}
                  aria-pressed={bgmPlaying}
                  className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400 ${
                    bgmPlaying
                      ? 'bg-amber-500 text-slate-950 border-amber-400 hover:bg-amber-400'
                      : 'bg-slate-900 text-slate-200 border-slate-700 hover:border-slate-600'
                  }`}
                >
                  {bgmPlaying ? (
                    <Volume2 className="w-3.5 h-3.5" />
                  ) : (
                    <VolumeX className="w-3.5 h-3.5" />
                  )}
                  <span>{bgmPlaying ? 'Stop Docking BGM' : 'Play Docking BGM'}</span>
                </button>

                <div className="grid grid-cols-3 sm:flex items-center gap-1.5">
                  {BGM_MODES.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      aria-pressed={bgmMode === m.id}
                      aria-label={m.label}
                      onClick={() => onBgmModeChange(m.id)}
                      className={`px-2 sm:px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap text-center cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400 ${
                        bgmMode === m.id
                          ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                          : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <span className="hidden sm:inline">{m.label}</span>
                      <span className="sm:hidden">{m.shortLabel}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
