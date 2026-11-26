import {
  ChevronDown,
  ChevronUp,
  Crosshair,
  Eye,
  EyeOff,
  Flame,
  Layers,
  Orbit,
  RotateCcw,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { BgmMode } from '../audio/dockingBgm';
import { BinaryMergerState } from '../physics/binaryMerger';
import {
  BLACK_HOLE_PRESETS,
  BlackHoleMetrics,
  BlackHoleParams,
  BlackHolePreset,
  CAMERA_PRESETS,
  CameraPreset,
} from '../physics/blackHolePhysics';
import { PhotonFate, PhotonTrajectory } from '../physics/geodesics';
import { ShooterConfig, ShooterDragMode } from '../scene/BlackHoleEngine';

export type DockTab = 'horizon' | 'disk' | 'shooter' | 'overlays';

interface ControlDockProps {
  activeTab: DockTab;
  onTabChange: (tab: DockTab) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  params: BlackHoleParams;
  metrics: BlackHoleMetrics;
  activePresetId: string | null;
  onSelectPreset: (preset: BlackHolePreset) => void;
  onUpdateParam: <K extends keyof BlackHoleParams>(key: K, value: BlackHoleParams[K]) => void;
  shooterConfig: ShooterConfig;
  onUpdateShooter: <K extends keyof ShooterConfig>(key: K, value: ShooterConfig[K]) => void;
  onFireSingle: () => void;
  onFireBurst: () => void;
  onClearPhotons: () => void;
  photonHistory: PhotonTrajectory[];
  previewTrajectory: PhotonTrajectory | null;
  dragMode: ShooterDragMode;
  binaryState: BinaryMergerState | null;
  onToggleBinaryMerger: (enabled: boolean) => void;
  onScrubMerger: (progress: number) => void;
  onReplayMerger: () => void;
  activeCameraId: string | null;
  onSelectCamera: (preset: CameraPreset) => void;
  bgmPlaying: boolean;
  bgmVolume: number;
  bgmMode: BgmMode;
  onToggleBgm: () => void;
  onBgmVolumeChange: (vol: number) => void;
  onBgmModeChange: (mode: BgmMode) => void;
}

function formatFateLabel(fate: PhotonFate): { label: string; colorClass: string } {
  switch (fate) {
    case 'captured':
      return { label: 'Captured by Horizon', colorClass: 'text-rose-400' };
    case 'orbited-captured':
      return { label: 'Orbited & Captured', colorClass: 'text-amber-400' };
    case 'orbited-escaped':
      return { label: 'Strong Lens Escape', colorClass: 'text-sky-400' };
    case 'deflected':
      return { label: 'Deflected', colorClass: 'text-emerald-400' };
  }
}

interface SliderControlProps {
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

function SliderControl({
  id,
  label,
  valueText,
  value,
  min,
  max,
  step,
  accent = 'amber',
  onChange,
}: SliderControlProps) {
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

export function ControlDock({
  activeTab,
  onTabChange,
  collapsed,
  onToggleCollapse,
  params,
  metrics,
  activePresetId,
  onSelectPreset,
  onUpdateParam,
  shooterConfig,
  onUpdateShooter,
  onFireSingle,
  onFireBurst,
  onClearPhotons,
  photonHistory,
  previewTrajectory,
  dragMode,
  binaryState,
  onToggleBinaryMerger,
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
}: ControlDockProps) {
  const bCritRs = metrics.criticalImpactParam / metrics.schwarzschildRadius;
  const capturedCount = photonHistory.filter(
    (p) => p.fate === 'captured' || p.fate === 'orbited-captured'
  ).length;
  const escapedCount = photonHistory.length - capturedCount;
  const latestShot = photonHistory[0] ?? null;

  const tabs: Array<{ id: DockTab; label: string; shortLabel: string; icon: typeof Orbit }> = [
    { id: 'horizon', label: 'Horizon & Lensing', shortLabel: 'Horizon', icon: Orbit },
    { id: 'disk', label: 'Accretion Disk', shortLabel: 'Disk', icon: Flame },
    { id: 'shooter', label: 'Photon Shooter', shortLabel: 'Shooter', icon: Crosshair },
    { id: 'overlays', label: 'View & Audio', shortLabel: 'Audio', icon: Layers },
  ];

  return (
    <div className="fixed bottom-3 sm:bottom-4 left-1/2 -translate-x-1/2 z-20 w-[min(940px,95vw)] flex flex-col items-center pointer-events-none">
      {/* Collapse / Expand toggle attached cleanly to dock top */}
      <button
        type="button"
        onClick={onToggleCollapse}
        aria-expanded={!collapsed}
        aria-controls="simulation-control-dock"
        className="pointer-events-auto inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-t-lg bg-[#0a0f18]/94 border border-b-0 border-slate-800 text-xs font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400"
      >
        {collapsed ? (
          <>
            <ChevronUp className="w-3.5 h-3.5 text-amber-400" />
            <span>Show Controls</span>
          </>
        ) : (
          <>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            <span>Hide Controls</span>
          </>
        )}
      </button>

      {/* Main Dock Panel (solid/rgba surface, no backdrop-filter over WebGL) */}
      <section
        id="simulation-control-dock"
        aria-label="Simulation Controls"
        className={`pointer-events-auto w-full rounded-xl bg-[#0a0f18]/94 border border-slate-800/95 shadow-2xl max-h-[46vh] sm:max-h-none overflow-y-auto transition-transform duration-200 ${
          collapsed ? 'hidden' : 'block'
        }`}
      >
        {/* Tab Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 pt-2.5 pb-2 border-b border-slate-800/80">
          <div
            role="tablist"
            aria-label="Control categories"
            className="grid grid-cols-4 sm:flex items-center gap-1 w-full sm:w-auto"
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
                  className={`inline-flex items-center justify-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400 ${
                    isActive
                      ? 'bg-amber-500/15 text-amber-300 border border-amber-500/35'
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
            {shooterConfig.enabled ? (
              <>
                <span>Drag emitter or aim ring</span>
                <span aria-hidden="true">·</span>
                <span>Drag space to orbit</span>
                <span aria-hidden="true">·</span>
                <span>Space fires</span>
              </>
            ) : (
              <>
                <span>Drag to orbit</span>
                <span aria-hidden="true">·</span>
                <span>Scroll to zoom</span>
                <span aria-hidden="true">·</span>
                <span>S shows shooter</span>
              </>
            )}
          </div>
        </div>

        {/* Active Tab Body */}
        <div className="p-4">
          {activeTab === 'horizon' && (
            <div className="space-y-3.5">
              {/* System Mode Switcher: Single Black Hole vs Binary Black Hole Merger */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-800/80">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-pressed={!params.binaryMerger}
                    onClick={() => onToggleBinaryMerger(false)}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400 ${
                      !params.binaryMerger
                        ? 'bg-amber-500/15 border-amber-500/45 text-amber-300'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Single Black Hole
                  </button>
                  <button
                    type="button"
                    aria-pressed={params.binaryMerger}
                    onClick={() => onToggleBinaryMerger(true)}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400 ${
                      params.binaryMerger
                        ? 'bg-amber-500/15 border-amber-500/45 text-amber-300'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Binary Merger (2 BH)
                  </button>
                </div>

                {params.binaryMerger && (
                  <div className="flex items-center gap-2.5">
                    {binaryState && (
                      <span
                        data-testid="binary-phase-readout"
                        className="text-xs font-mono tabular-nums text-slate-300 whitespace-nowrap"
                      >
                        <span
                          className={
                            binaryState.phase === 'merger'
                              ? 'text-rose-400'
                              : binaryState.phase === 'ringdown'
                                ? 'text-sky-400'
                                : 'text-amber-300'
                          }
                        >
                          {binaryState.phase === 'inspiral'
                            ? 'Inspiral'
                            : binaryState.phase === 'merger'
                              ? 'Coalescence'
                              : 'Ringdown'}
                        </span>
                        <span className="text-slate-600 mx-1.5" aria-hidden="true">
                          ·
                        </span>
                        <span>d {binaryState.separationInRs.toFixed(2)} r_s</span>
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={onReplayMerger}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/40 transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-sky-400"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Replay Merger</span>
                    </button>
                  </div>
                )}
              </div>

              {!params.binaryMerger ? (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {BLACK_HOLE_PRESETS.map((preset) => {
                    const active = activePresetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => onSelectPreset(preset)}
                        className={`text-left px-3 py-2 rounded-lg border transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400 ${
                          active
                            ? 'bg-amber-500/12 border-amber-500/45 text-slate-100'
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
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <SliderControl
                    id="slider-merger-timeline"
                    label="Merger Timeline"
                    valueText={`${Math.round((binaryState?.progress ?? 0) * 100)}%`}
                    value={binaryState?.progress ?? 0}
                    min={0}
                    max={1}
                    step={0.005}
                    accent="cyan"
                    onChange={onScrubMerger}
                  />
                  <SliderControl
                    id="slider-mass-ratio"
                    label="Mass Ratio (q = M₂/M₁)"
                    valueText={params.binaryMassRatio.toFixed(2)}
                    value={params.binaryMassRatio}
                    min={0.25}
                    max={1.0}
                    step={0.05}
                    onChange={(v) => onUpdateParam('binaryMassRatio', v)}
                  />
                  <SliderControl
                    id="slider-binary-sep"
                    label="Initial Separation"
                    valueText={`${params.binarySeparationRs.toFixed(1)} r_s`}
                    value={params.binarySeparationRs}
                    min={5.0}
                    max={24.0}
                    step={0.5}
                    onChange={(v) => onUpdateParam('binarySeparationRs', v)}
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <SliderControl
                  id="slider-mass"
                  label={params.binaryMerger ? 'Total System Mass (M)' : 'Singularity Mass (M)'}
                  valueText={`${params.mass.toFixed(2)} M`}
                  value={params.mass}
                  min={0.45}
                  max={2.1}
                  step={0.05}
                  onChange={(v) => onUpdateParam('mass', v)}
                />
                <SliderControl
                  id="slider-spin"
                  label="Kerr Spin (a / M)"
                  valueText={params.spin.toFixed(2)}
                  value={params.spin}
                  min={0.0}
                  max={0.98}
                  step={0.02}
                  onChange={(v) => onUpdateParam('spin', v)}
                />
                <SliderControl
                  id="slider-lensing"
                  label="Lensing Strength"
                  valueText={`${params.lensingStrength.toFixed(2)}x`}
                  value={params.lensingStrength}
                  min={0.25}
                  max={1.85}
                  step={0.05}
                  onChange={(v) => onUpdateParam('lensingStrength', v)}
                />
              </div>
            </div>
          )}

          {activeTab === 'disk' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <SliderControl
                  id="slider-disk-density"
                  label="Plasma Density"
                  valueText={`${params.diskDensity.toFixed(2)}`}
                  value={params.diskDensity}
                  min={0.2}
                  max={2.0}
                  step={0.05}
                  onChange={(v) => onUpdateParam('diskDensity', v)}
                />
                <SliderControl
                  id="slider-disk-temp"
                  label="Blackbody Temp"
                  valueText={`${Math.round(params.diskTemperature * 6200)} K`}
                  value={params.diskTemperature}
                  min={0.5}
                  max={1.6}
                  step={0.05}
                  onChange={(v) => onUpdateParam('diskTemperature', v)}
                />
                <SliderControl
                  id="slider-doppler"
                  label="Doppler Beaming"
                  valueText={`${params.dopplerStrength.toFixed(2)}x`}
                  value={params.dopplerStrength}
                  min={0.0}
                  max={1.5}
                  step={0.05}
                  onChange={(v) => onUpdateParam('dopplerStrength', v)}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
                <SliderControl
                  id="slider-disk-outer"
                  label="Outer Radius"
                  valueText={`${params.diskOuterRs.toFixed(1)} r_s`}
                  value={params.diskOuterRs}
                  min={3.5}
                  max={8.5}
                  step={0.1}
                  onChange={(v) => onUpdateParam('diskOuterRs', v)}
                />
                <SliderControl
                  id="slider-time-scale"
                  label="Orbital Time Scale"
                  valueText={`${params.timeScale.toFixed(2)}x`}
                  value={params.timeScale}
                  min={0.0}
                  max={2.5}
                  step={0.05}
                  onChange={(v) => onUpdateParam('timeScale', v)}
                />
                <div className="flex items-center justify-end">
                  <button
                    type="button"
                    aria-pressed={params.showDisk}
                    onClick={() => onUpdateParam('showDisk', !params.showDisk)}
                    className={`w-full sm:w-auto px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400 ${
                      params.showDisk
                        ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Accretion Disk: {params.showDisk ? 'On' : 'Off'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'shooter' && (
            !shooterConfig.enabled ? (
              <div
                data-testid="photon-telemetry"
                className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 py-1"
              >
                <div className="space-y-0.5">
                  <p className="text-xs font-medium text-slate-200">
                    Photon shooter is hidden
                  </p>
                  <p className="text-xs text-slate-400">
                    Emitter probe, aim reticle, and geodesic preview are off for unobstructed viewing and orbiting.
                  </p>
                </div>
                <button
                  type="button"
                  aria-pressed={false}
                  onClick={() => onUpdateShooter('enabled', true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-sky-500 hover:bg-sky-400 text-slate-950 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-sky-300"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Show Shooter</span>
                </button>
              </div>
            ) : (
              <div className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="flex flex-col gap-1.5">
                    <SliderControl
                      id="slider-impact-param"
                      label="Impact Parameter (b)"
                      valueText={`${shooterConfig.impactParamRs.toFixed(2)} r_s`}
                      value={shooterConfig.impactParamRs}
                      min={0.6}
                      max={6.0}
                      step={0.02}
                      accent="cyan"
                      onChange={(v) => onUpdateShooter('impactParamRs', v)}
                    />
                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span>b_crit = {bCritRs.toFixed(2)} r_s</span>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateShooter('impactParamRs', Number((bCritRs + 0.04).toFixed(2)))
                        }
                        className="text-sky-400 hover:text-sky-300 font-medium cursor-pointer focus-visible:outline-2 focus-visible:outline-sky-400"
                      >
                        Snap to Grazing
                      </button>
                    </div>
                  </div>

                  <SliderControl
                    id="slider-elevation"
                    label="Plane Tilt (Elevation)"
                    valueText={`${shooterConfig.elevationDeg.toFixed(0)}°`}
                    value={shooterConfig.elevationDeg}
                    min={-65}
                    max={65}
                    step={1}
                    accent="cyan"
                    onChange={(v) => onUpdateShooter('elevationDeg', v)}
                  />

                  <SliderControl
                    id="slider-azimuth"
                    label="Emitter Azimuth"
                    valueText={`${shooterConfig.azimuthDeg.toFixed(0)}°`}
                    value={shooterConfig.azimuthDeg}
                    min={-180}
                    max={180}
                    step={5}
                    accent="cyan"
                    onChange={(v) => onUpdateShooter('azimuthDeg', v)}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-slate-800/80">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={onFireSingle}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-sky-500 hover:bg-sky-400 text-slate-950 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-sky-300"
                    >
                      <Crosshair className="w-3.5 h-3.5" />
                      <span>Fire Photon</span>
                    </button>
                    <button
                      type="button"
                      onClick={onFireBurst}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/40 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>7-Ray Burst</span>
                    </button>
                    <button
                      type="button"
                      aria-pressed={shooterConfig.clickToShoot}
                      onClick={() =>
                        onUpdateShooter('clickToShoot', !shooterConfig.clickToShoot)
                      }
                      className={`px-3 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-sky-400 ${
                        shooterConfig.clickToShoot
                          ? 'bg-sky-500/15 border-sky-500/45 text-sky-300'
                          : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Click to Shoot: {shooterConfig.clickToShoot ? 'On' : 'Off'}
                    </button>
                    <button
                      type="button"
                      onClick={onClearPhotons}
                      disabled={photonHistory.length === 0}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-slate-900 hover:bg-slate-800 disabled:opacity-45 disabled:cursor-not-allowed text-slate-300 border border-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Clear</span>
                    </button>
                    <button
                      type="button"
                      aria-pressed={true}
                      onClick={() => onUpdateShooter('enabled', false)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-700/80 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-sky-400"
                    >
                      <EyeOff className="w-3.5 h-3.5" />
                      <span>Hide Shooter</span>
                    </button>
                  </div>

                  {/* Live Geodesic Readout (Unboxed typographic telemetry) */}
                  <div
                    data-testid="photon-telemetry"
                    className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums text-slate-300"
                  >
                    {dragMode !== 'idle' && previewTrajectory ? (
                      <>
                        <span className="text-sky-300">
                          {dragMode === 'aim' ? 'Aiming' : 'Moving Emitter'}
                        </span>
                        <span className="text-slate-600" aria-hidden="true">
                          ·
                        </span>
                        <span className={formatFateLabel(previewTrajectory.fate).colorClass}>
                          {formatFateLabel(previewTrajectory.fate).label}
                        </span>
                        <span className="text-slate-600" aria-hidden="true">
                          ·
                        </span>
                        <span>b {previewTrajectory.impactParameterInRs.toFixed(2)} r_s</span>
                        <span className="text-slate-600" aria-hidden="true">
                          ·
                        </span>
                        <span>Δφ {previewTrajectory.deflectionDeg.toFixed(1)}°</span>
                      </>
                    ) : latestShot ? (
                      <>
                        <span className={formatFateLabel(latestShot.fate).colorClass}>
                          {formatFateLabel(latestShot.fate).label}
                        </span>
                        <span className="text-slate-600" aria-hidden="true">
                          ·
                        </span>
                        <span>b {latestShot.impactParameterInRs.toFixed(2)} r_s</span>
                        <span className="text-slate-600" aria-hidden="true">
                          ·
                        </span>
                        <span>Δφ {latestShot.deflectionDeg.toFixed(1)}°</span>
                        <span className="text-slate-600" aria-hidden="true">
                          ·
                        </span>
                        <span>
                          {capturedCount} cap / {escapedCount} esc
                        </span>
                      </>
                    ) : previewTrajectory ? (
                      <>
                        <span className={formatFateLabel(previewTrajectory.fate).colorClass}>
                          {formatFateLabel(previewTrajectory.fate).label}
                        </span>
                        <span className="text-slate-600" aria-hidden="true">
                          ·
                        </span>
                        <span>b {previewTrajectory.impactParameterInRs.toFixed(2)} r_s</span>
                        <span className="text-slate-600" aria-hidden="true">
                          ·
                        </span>
                        <span>Δφ {previewTrajectory.deflectionDeg.toFixed(1)}°</span>
                        <span className="text-slate-600" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-slate-400">Drag emitter or aim ring</span>
                      </>
                    ) : (
                      <span className="text-slate-400">
                        Drag emitter or aim ring · Press Space to fire
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )
          )}

          {activeTab === 'overlays' && (
            <div className="space-y-3.5">
              {/* Row 1: Camera Angles & Relativistic Reference Overlays */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-400">Camera Angles</span>
                <div className="grid grid-cols-2 sm:flex items-center gap-2">
                  {CAMERA_PRESETS.map((cam) => {
                    const active = activeCameraId === cam.id;
                    return (
                      <button
                        key={cam.id}
                        type="button"
                        onClick={() => onSelectCamera(cam)}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400 ${
                          active
                            ? 'bg-amber-500/15 border-amber-500/45 text-amber-300'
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
                  aria-pressed={shooterConfig.enabled}
                  onClick={() => onUpdateShooter('enabled', !shooterConfig.enabled)}
                  className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-sky-400 ${
                    shooterConfig.enabled
                      ? 'bg-sky-500/15 border-sky-500/45 text-sky-300'
                      : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {shooterConfig.enabled ? (
                    <Eye className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <EyeOff className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>{shooterConfig.enabled ? 'Hide Shooter' : 'Show Shooter'}</span>
                </button>
                <button
                  type="button"
                  aria-pressed={params.showPhotonSphere}
                  onClick={() =>
                    onUpdateParam('showPhotonSphere', !params.showPhotonSphere)
                  }
                  className={`px-2.5 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-sky-400 ${
                    params.showPhotonSphere
                      ? 'bg-sky-500/15 border-sky-500/45 text-sky-300'
                      : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Photon Sphere
                </button>
                <button
                  type="button"
                  aria-pressed={params.showIsco}
                  onClick={() => onUpdateParam('showIsco', !params.showIsco)}
                  className={`px-2.5 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400 ${
                    params.showIsco
                      ? 'bg-amber-500/15 border-amber-500/45 text-amber-300'
                      : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  ISCO Ring
                </button>
                <button
                  type="button"
                  aria-pressed={params.showSpacetimeGrid}
                  onClick={() =>
                    onUpdateParam('showSpacetimeGrid', !params.showSpacetimeGrid)
                  }
                  className={`px-2.5 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400 ${
                    params.showSpacetimeGrid
                      ? 'bg-amber-500/15 border-amber-500/45 text-amber-300'
                      : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Spacetime Well
                </button>
                <button
                  type="button"
                  aria-pressed={params.showCelestialGrid}
                  onClick={() =>
                    onUpdateParam('showCelestialGrid', !params.showCelestialGrid)
                  }
                  className={`px-2.5 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-sky-400 ${
                    params.showCelestialGrid
                      ? 'bg-sky-500/15 border-sky-500/45 text-sky-300'
                      : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Lensed Grid
                </button>
                <button
                  type="button"
                  aria-pressed={params.showStarfield}
                  onClick={() => onUpdateParam('showStarfield', !params.showStarfield)}
                  className={`px-2.5 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400 ${
                    params.showStarfield
                      ? 'bg-amber-500/15 border-amber-500/45 text-amber-300'
                      : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Deep Starfield
                </button>
              </div>

              {/* Row 3: Procedural Interstellar Docking Soundtrack Controls */}
              <div className="grid grid-cols-1 md:grid-cols-[auto_1fr_200px] items-center gap-3 pt-2.5 border-t border-slate-800/80">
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

                <SliderControl
                  id="slider-bgm-volume"
                  label="Soundtrack Volume"
                  valueText={`${Math.round(bgmVolume * 100)}%`}
                  value={bgmVolume}
                  min={0}
                  max={1}
                  step={0.05}
                  onChange={onBgmVolumeChange}
                />
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
