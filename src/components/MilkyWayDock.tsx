import {
  ChevronDown,
  ChevronUp,
  Compass,
  Layers,
  RotateCcw,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { BgmMode } from '../audio/dockingBgm';
import {
  GalaxyMergerState,
  MAX_GALAXY_MERGER_SEPARATION,
  MIN_GALAXY_MERGER_SEPARATION,
} from '../physics/galaxyMerger';
import {
  MILKY_WAY_CAMERA_PRESETS,
  MILKY_WAY_PRESETS,
  MilkyWayCameraPreset,
  MilkyWayParams,
  MilkyWayPreset,
} from '../physics/milkyWay';

export type MilkyWayDockTab = 'structure' | 'landmarks' | 'audio';

interface MilkyWayDockProps {
  activeTab: MilkyWayDockTab;
  onTabChange: (tab: MilkyWayDockTab) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  params: MilkyWayParams;
  activePresetId: string | null;
  onSelectPreset: (preset: MilkyWayPreset) => void;
  onUpdateParam: <K extends keyof MilkyWayParams>(key: K, value: MilkyWayParams[K]) => void;
  mergerState: GalaxyMergerState | null;
  onToggleAndromedaMerger: (enabled: boolean) => void;
  onScrubMerger: (progress: number) => void;
  onReplayMerger: () => void;
  activeCameraId: string | null;
  onSelectCamera: (preset: MilkyWayCameraPreset) => void;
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

function GalaxySlider({
  id,
  label,
  valueText,
  value,
  min,
  max,
  step,
  accent = 'cyan',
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

export function MilkyWayDock({
  activeTab,
  onTabChange,
  collapsed,
  onToggleCollapse,
  params,
  activePresetId,
  onSelectPreset,
  onUpdateParam,
  mergerState,
  onToggleAndromedaMerger,
  onScrubMerger,
  onReplayMerger,
  activeCameraId,
  onSelectCamera,
  bgmPlaying,
  bgmVolume,
  bgmMode,
  onToggleBgm,
  onBgmVolumeChange,
  onBgmModeChange,
}: MilkyWayDockProps) {
  const tabs: Array<{ id: MilkyWayDockTab; label: string; shortLabel: string; icon: typeof Sparkles }> = [
    { id: 'structure', label: 'Spiral Structure', shortLabel: 'Structure', icon: Sparkles },
    { id: 'landmarks', label: 'Landmarks & Layers', shortLabel: 'Landmarks', icon: Compass },
    { id: 'audio', label: 'View & Audio', shortLabel: 'Audio', icon: Layers },
  ];

  return (
    <div className="fixed bottom-3 sm:bottom-4 left-1/2 -translate-x-1/2 z-20 w-[min(940px,95vw)] flex flex-col items-center pointer-events-none">
      <button
        type="button"
        onClick={onToggleCollapse}
        aria-expanded={!collapsed}
        aria-controls="milkyway-control-dock"
        className="pointer-events-auto inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-t-lg bg-[#0a0f18]/94 border border-b-0 border-slate-800 text-xs font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-sky-400"
      >
        {collapsed ? (
          <>
            <ChevronUp className="w-3.5 h-3.5 text-sky-400" />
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
        id="milkyway-control-dock"
        aria-label="Milky Way Controls"
        className={`pointer-events-auto w-full rounded-xl bg-[#0a0f18]/94 border border-slate-800/95 shadow-2xl max-h-[46vh] sm:max-h-none overflow-y-auto ${
          collapsed ? 'hidden' : 'block'
        }`}
      >
        {/* Tab Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 pt-2.5 pb-2 border-b border-slate-800/80">
          <div
            role="tablist"
            aria-label="Milky Way control categories"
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
                  className={`inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-sky-400 ${
                    isActive
                      ? 'bg-sky-500/15 text-sky-300 border border-sky-500/40'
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
            <span>Right-drag to pan</span>
            <span aria-hidden="true">·</span>
            <span>Scroll to zoom</span>
          </div>
        </div>

        {/* Active Tab Body */}
        <div className="p-4">
          {activeTab === 'structure' && (
            <div className="space-y-3.5">
              {/* Simulation Mode Switcher: Single Milky Way vs Milky Way + Andromeda (M31) Merger */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-950/80 border border-slate-800">
                  <button
                    type="button"
                    aria-pressed={!params.andromedaMerger}
                    onClick={() => onToggleAndromedaMerger(false)}
                    className={`px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-sky-400 ${
                      !params.andromedaMerger
                        ? 'bg-sky-500/18 text-sky-300 border border-sky-500/40'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    Single Milky Way
                  </button>
                  <button
                    type="button"
                    aria-pressed={params.andromedaMerger}
                    onClick={() => onToggleAndromedaMerger(true)}
                    className={`px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-rose-400 ${
                      params.andromedaMerger
                        ? 'bg-rose-500/18 text-rose-300 border border-rose-500/40'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    Andromeda Merger (M31)
                  </button>
                </div>

                {params.andromedaMerger && (
                  <button
                    type="button"
                    onClick={onReplayMerger}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-rose-400"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Replay Merger</span>
                  </button>
                )}
              </div>

              {params.andromedaMerger ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
                  <GalaxySlider
                    id="slider-mw-merger-progress"
                    label="Cosmic Timeline (0 – 6.5 Gyr)"
                    valueText={
                      mergerState
                        ? `${mergerState.timeGyr.toFixed(1)} Gyr · ${Math.round(mergerState.progress * 100)}%`
                        : '0.0 Gyr · 0%'
                    }
                    value={mergerState?.progress ?? 0}
                    min={0}
                    max={1}
                    step={0.01}
                    accent="amber"
                    onChange={onScrubMerger}
                  />
                  <GalaxySlider
                    id="slider-mw-merger-sep"
                    label="Initial Separation"
                    valueText={`${(2.54 * (params.mergerInitialSeparation / 76)).toFixed(2)} Mly`}
                    value={params.mergerInitialSeparation}
                    min={MIN_GALAXY_MERGER_SEPARATION}
                    max={MAX_GALAXY_MERGER_SEPARATION}
                    step={2}
                    onChange={(v) => onUpdateParam('mergerInitialSeparation', v)}
                  />
                  <GalaxySlider
                    id="slider-mw-merger-speed"
                    label="Merger Speed"
                    valueText={`${params.mergerSpeed.toFixed(2)}x`}
                    value={params.mergerSpeed}
                    min={0.25}
                    max={2.5}
                    step={0.05}
                    onChange={(v) => onUpdateParam('mergerSpeed', v)}
                  />
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {MILKY_WAY_PRESETS.map((preset) => {
                      const active = activePresetId === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => onSelectPreset(preset)}
                          className={`text-left px-3 py-2 rounded-lg border transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-sky-400 ${
                            active
                              ? 'bg-sky-500/15 border-sky-500/45 text-slate-100'
                              : 'bg-slate-900/60 border-slate-800 text-slate-300 hover:border-slate-700 hover:text-white'
                          }`}
                        >
                          <div className="text-xs font-semibold truncate">{preset.name}</div>
                          <div className="text-[11px] text-slate-400 truncate mt-0.5">
                            {preset.subtitle}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <GalaxySlider
                      id="slider-mw-arms"
                      label="Spiral Arms"
                      valueText={`${params.armCount}`}
                      value={params.armCount}
                      min={2}
                      max={6}
                      step={1}
                      onChange={(v) => onUpdateParam('armCount', v)}
                    />
                    <GalaxySlider
                      id="slider-mw-winding"
                      label="Spiral Pitch Winding"
                      valueText={params.spiralTightness.toFixed(2)}
                      value={params.spiralTightness}
                      min={0.2}
                      max={0.55}
                      step={0.01}
                      onChange={(v) => onUpdateParam('spiralTightness', v)}
                    />
                    <GalaxySlider
                      id="slider-mw-bar"
                      label="Central Bar Elongation"
                      valueText={`${Math.round(params.barStrength * 100)}%`}
                      value={params.barStrength}
                      min={0.0}
                      max={1.0}
                      step={0.05}
                      accent="amber"
                      onChange={(v) => onUpdateParam('barStrength', v)}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <GalaxySlider
                      id="slider-mw-core"
                      label="Core & Sgr A* Glow"
                      valueText={`${params.coreBrightness.toFixed(2)}x`}
                      value={params.coreBrightness}
                      min={0.45}
                      max={1.9}
                      step={0.05}
                      accent="amber"
                      onChange={(v) => onUpdateParam('coreBrightness', v)}
                    />
                    <GalaxySlider
                      id="slider-mw-nebula"
                      label="H-II Nebulae & Gas"
                      valueText={`${params.nebulaIntensity.toFixed(2)}x`}
                      value={params.nebulaIntensity}
                      min={0.0}
                      max={1.8}
                      step={0.05}
                      onChange={(v) => onUpdateParam('nebulaIntensity', v)}
                    />
                    <GalaxySlider
                      id="slider-mw-speed"
                      label="Galactic Rotation Speed"
                      valueText={`${params.rotationSpeed.toFixed(2)}x`}
                      value={params.rotationSpeed}
                      min={0.0}
                      max={3.0}
                      step={0.05}
                      onChange={(v) => onUpdateParam('rotationSpeed', v)}
                    />
                  </div>
                </>
              )}
            </div>
          )}

          {activeTab === 'landmarks' && (
            <div className="space-y-3.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-400">Fly To Region</span>
                <div className="grid grid-cols-2 sm:flex flex-wrap items-center gap-2">
                  {MILKY_WAY_CAMERA_PRESETS.map((cam) => {
                    const active = activeCameraId === cam.id;
                    return (
                      <button
                        key={cam.id}
                        type="button"
                        onClick={() => onSelectCamera(cam)}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-sky-400 ${
                          active
                            ? 'bg-sky-500/15 border-sky-500/45 text-sky-300'
                            : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700 hover:text-white'
                        }`}
                      >
                        {cam.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 pt-2 border-t border-slate-800/80">
                <button
                  type="button"
                  aria-pressed={params.showSolarMarker}
                  onClick={() => onUpdateParam('showSolarMarker', !params.showSolarMarker)}
                  className={`px-2.5 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-sky-400 ${
                    params.showSolarMarker
                      ? 'bg-sky-500/15 border-sky-500/45 text-sky-300'
                      : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Solar Marker
                </button>
                <button
                  type="button"
                  aria-pressed={params.showLabels}
                  onClick={() => onUpdateParam('showLabels', !params.showLabels)}
                  className={`px-2.5 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-sky-400 ${
                    params.showLabels
                      ? 'bg-sky-500/15 border-sky-500/45 text-sky-300'
                      : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Region Labels
                </button>
                <button
                  type="button"
                  aria-pressed={params.showArmGuides}
                  onClick={() => onUpdateParam('showArmGuides', !params.showArmGuides)}
                  className={`px-2.5 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-sky-400 ${
                    params.showArmGuides
                      ? 'bg-sky-500/15 border-sky-500/45 text-sky-300'
                      : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Arm Guides
                </button>
                <button
                  type="button"
                  aria-pressed={params.showNebulae}
                  onClick={() => onUpdateParam('showNebulae', !params.showNebulae)}
                  className={`px-2.5 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400 ${
                    params.showNebulae
                      ? 'bg-amber-500/15 border-amber-500/45 text-amber-300'
                      : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  H-II Nebulae
                </button>
                <button
                  type="button"
                  aria-pressed={params.showDustLanes}
                  onClick={() => onUpdateParam('showDustLanes', !params.showDustLanes)}
                  className={`px-2.5 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400 ${
                    params.showDustLanes
                      ? 'bg-amber-500/15 border-amber-500/45 text-amber-300'
                      : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Dust Lanes
                </button>
                <button
                  type="button"
                  aria-pressed={params.showGlobularHalo}
                  onClick={() => onUpdateParam('showGlobularHalo', !params.showGlobularHalo)}
                  className={`px-2.5 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400 ${
                    params.showGlobularHalo
                      ? 'bg-amber-500/15 border-amber-500/45 text-amber-300'
                      : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Globular Halo
                </button>
              </div>
            </div>
          )}

          {activeTab === 'audio' && (
            <div className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <GalaxySlider
                  id="slider-mw-dust"
                  label="Dark Dust Rift Opacity"
                  valueText={`${params.dustIntensity.toFixed(2)}x`}
                  value={params.dustIntensity}
                  min={0.0}
                  max={1.6}
                  step={0.05}
                  accent="amber"
                  onChange={(v) => onUpdateParam('dustIntensity', v)}
                />
                <GalaxySlider
                  id="slider-mw-bgm-volume"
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
