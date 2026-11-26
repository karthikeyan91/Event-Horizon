import { Eye, EyeOff, Orbit, Pause, Play, RotateCcw, Sparkles, Volume2, VolumeX } from 'lucide-react';
import { BinaryMergerState } from '../physics/binaryMerger';
import { BlackHoleMetrics } from '../physics/blackHolePhysics';
import { GalaxyMergerState } from '../physics/galaxyMerger';
import { MilkyWayMetrics } from '../physics/milkyWay';

export type SceneMode = 'blackhole' | 'milkyway';

interface TopTelemetryBarProps {
  sceneMode: SceneMode;
  onSceneModeChange: (mode: SceneMode) => void;
  metrics: BlackHoleMetrics;
  milkyWayMetrics: MilkyWayMetrics;
  spin: number;
  lensingStrength: number;
  binaryMerger: boolean;
  binaryState: BinaryMergerState | null;
  andromedaMerger: boolean;
  galaxyMergerState: GalaxyMergerState | null;
  shooterVisible: boolean;
  onToggleShooterVisible: () => void;
  paused: boolean;
  bgmPlaying: boolean;
  onToggleBgm: () => void;
  onTogglePause: () => void;
  onResetAll: () => void;
}

function formatMergerPhase(phase: BinaryMergerState['phase']): {
  label: string;
  colorClass: string;
} {
  switch (phase) {
    case 'inspiral':
      return { label: 'Inspiral', colorClass: 'text-amber-300' };
    case 'merger':
      return { label: 'Coalescence', colorClass: 'text-rose-400' };
    case 'ringdown':
      return { label: 'Ringdown', colorClass: 'text-sky-400' };
  }
}

function formatGalaxyMergerPhase(phase: GalaxyMergerState['phase']): {
  label: string;
  colorClass: string;
} {
  switch (phase) {
    case 'approach':
      return { label: 'Approach', colorClass: 'text-sky-300' };
    case 'tidal-pass':
      return { label: 'Tidal Flyby', colorClass: 'text-amber-300' };
    case 'coalescence':
      return { label: 'Milkomeda', colorClass: 'text-rose-400' };
  }
}

export function TopTelemetryBar({
  sceneMode,
  onSceneModeChange,
  metrics,
  milkyWayMetrics,
  spin,
  lensingStrength,
  binaryMerger,
  binaryState,
  andromedaMerger,
  galaxyMergerState,
  shooterVisible,
  onToggleShooterVisible,
  paused,
  bgmPlaying,
  onToggleBgm,
  onTogglePause,
  onResetAll,
}: TopTelemetryBarProps) {
  const phaseInfo = binaryState ? formatMergerPhase(binaryState.phase) : null;
  const galaxyPhaseInfo = galaxyMergerState
    ? formatGalaxyMergerPhase(galaxyMergerState.phase)
    : null;

  return (
    <header className="fixed top-0 inset-x-0 z-20 pointer-events-none">
      <div className="mx-auto max-w-[1440px] px-2.5 sm:px-5 pt-3">
        <div className="pointer-events-auto flex items-center justify-between gap-1.5 sm:gap-2.5 px-2.5 sm:px-3.5 py-2 rounded-lg bg-[#090d14]/92 border border-slate-800/90">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 shrink-0">
            <h1 className="hidden lg:block text-sm font-semibold tracking-tight text-slate-100 whitespace-nowrap shrink-0">
              Event Horizon Lab
            </h1>

            <div
              role="tablist"
              aria-label="Simulation view"
              className="inline-flex items-center p-0.5 rounded-md bg-slate-950/90 border border-slate-800 shrink-0"
            >
              <button
                type="button"
                role="tab"
                aria-selected={sceneMode === 'blackhole'}
                onClick={() => onSceneModeChange('blackhole')}
                className={`inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400 ${
                  sceneMode === 'blackhole'
                    ? 'bg-amber-500/18 text-amber-300 border border-amber-500/40'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                <Orbit className="w-3.5 h-3.5 shrink-0" />
                <span>Black Hole</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={sceneMode === 'milkyway'}
                onClick={() => onSceneModeChange('milkyway')}
                className={`inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-sky-400 ${
                  sceneMode === 'milkyway'
                    ? 'bg-sky-500/18 text-sky-300 border border-sky-500/40'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>Milky Way</span>
              </button>
            </div>
          </div>

          <div
            aria-label={
              sceneMode === 'milkyway'
                ? 'Milky Way Galactic Readout'
                : 'Relativistic Metric Readout'
            }
            className="hidden xl:flex items-center gap-2 text-xs font-mono tabular-nums text-slate-300 min-w-0"
          >
            {sceneMode === 'milkyway' && andromedaMerger && galaxyMergerState && galaxyPhaseInfo ? (
              <>
                <div className="flex items-baseline gap-1 whitespace-nowrap">
                  <span className="text-slate-500">Phase</span>
                  <span data-testid="metric-mw-merger-phase" className={`${galaxyPhaseInfo.colorClass} font-medium`}>
                    {galaxyPhaseInfo.label}
                  </span>
                </div>
                <span className="text-slate-700" aria-hidden="true">
                  ·
                </span>
                <div className="flex items-baseline gap-1 whitespace-nowrap">
                  <span className="text-slate-500">d</span>
                  <span data-testid="metric-mw-merger-sep" className="text-slate-100 font-medium">
                    {galaxyMergerState.separationKly >= 1000
                      ? `${(galaxyMergerState.separationKly / 1000).toFixed(2)} Mly`
                      : `${galaxyMergerState.separationKly} kly`}
                  </span>
                </div>
                <span className="text-slate-700" aria-hidden="true">
                  ·
                </span>
                <div className="flex items-baseline gap-1 whitespace-nowrap">
                  <span className="text-slate-500">v_rel</span>
                  <span className="text-sky-400 font-medium">
                    {galaxyMergerState.relativeVelocityKms} km/s
                  </span>
                </div>
                <span className="text-slate-700" aria-hidden="true">
                  ·
                </span>
                <div className="flex items-baseline gap-1 whitespace-nowrap">
                  <span className="text-slate-500">t</span>
                  <span className="text-amber-300 font-medium">
                    +{galaxyMergerState.timeGyr.toFixed(1)} Gyr
                  </span>
                </div>
                <span className="hidden 2xl:inline text-slate-700" aria-hidden="true">
                  ·
                </span>
                <div className="hidden 2xl:flex items-baseline gap-1 whitespace-nowrap">
                  <span className="text-slate-500">M_tot</span>
                  <span className="text-slate-200 font-medium">2.65T M☉</span>
                </div>
              </>
            ) : sceneMode === 'milkyway' ? (
              <>
                <div className="flex items-baseline gap-1 whitespace-nowrap">
                  <span className="text-slate-500">Ø</span>
                  <span data-testid="metric-mw-diameter" className="text-slate-100 font-medium">
                    {milkyWayMetrics.diameterKly} kly
                  </span>
                </div>
                <span className="text-slate-700" aria-hidden="true">
                  ·
                </span>
                <div className="flex items-baseline gap-1 whitespace-nowrap">
                  <span className="text-slate-500">Bar</span>
                  <span className="text-amber-300 font-medium">
                    {milkyWayMetrics.barLengthKly} kly
                  </span>
                </div>
                <span className="text-slate-700" aria-hidden="true">
                  ·
                </span>
                <div className="flex items-baseline gap-1 whitespace-nowrap">
                  <span className="text-slate-500">Sun</span>
                  <span data-testid="metric-mw-sun" className="text-sky-400 font-medium">
                    {milkyWayMetrics.sunDistanceKly} kly
                  </span>
                </div>
                <span className="text-slate-700" aria-hidden="true">
                  ·
                </span>
                <div className="flex items-baseline gap-1 whitespace-nowrap">
                  <span className="text-slate-500">v_⊙</span>
                  <span className="text-slate-100 font-medium">
                    {milkyWayMetrics.sunOrbitalSpeedKms} km/s
                  </span>
                </div>
                <span className="text-slate-700" aria-hidden="true">
                  ·
                </span>
                <div className="flex items-baseline gap-1 whitespace-nowrap">
                  <span className="text-slate-500">Sgr A*</span>
                  <span className="text-amber-300 font-medium">
                    {milkyWayMetrics.sgrAMassMillionSolar}M M☉
                  </span>
                </div>
              </>
            ) : binaryMerger && binaryState && phaseInfo ? (
              <>
                <div className="flex items-baseline gap-1 whitespace-nowrap">
                  <span className="text-slate-500">Phase</span>
                  <span data-testid="metric-binary-phase" className={`${phaseInfo.colorClass} font-medium`}>
                    {phaseInfo.label}
                  </span>
                </div>
                <span className="text-slate-700" aria-hidden="true">
                  ·
                </span>
                <div className="flex items-baseline gap-1 whitespace-nowrap">
                  <span className="text-slate-500">d</span>
                  <span data-testid="metric-binary-sep" className="text-slate-100 font-medium">
                    {binaryState.separationInRs.toFixed(2)} r_s
                  </span>
                </div>
                <span className="text-slate-700" aria-hidden="true">
                  ·
                </span>
                <div className="flex items-baseline gap-1 whitespace-nowrap">
                  <span className="text-slate-500">M₁/M₂</span>
                  <span className="text-amber-300 font-medium">
                    {binaryState.mass1.toFixed(1)}/{binaryState.mass2.toFixed(1)} M
                  </span>
                </div>
                <span className="text-slate-700" aria-hidden="true">
                  ·
                </span>
                <div className="flex items-baseline gap-1 whitespace-nowrap">
                  <span className="text-slate-500">h_GW</span>
                  <span className="text-sky-400 font-medium">
                    {(binaryState.gwStrain * 100).toFixed(0)}%
                  </span>
                </div>
                <span className="hidden 2xl:inline text-slate-700" aria-hidden="true">
                  ·
                </span>
                <div className="hidden 2xl:flex items-baseline gap-1 whitespace-nowrap">
                  <span className="text-slate-500">ΔE_GW</span>
                  <span className="text-slate-200 font-medium">
                    {(binaryState.radiatedMassFraction * 100).toFixed(1)}% M
                  </span>
                </div>
                <span className="hidden 2xl:inline text-slate-700" aria-hidden="true">
                  ·
                </span>
                <div className="hidden 2xl:flex items-baseline gap-1 whitespace-nowrap">
                  <span className="text-slate-500">a_f</span>
                  <span className="text-slate-200 font-medium">
                    {binaryState.remnantSpin.toFixed(2)}
                  </span>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-baseline gap-1 whitespace-nowrap">
                  <span className="text-slate-500">r_s</span>
                  <span data-testid="metric-rs" className="text-slate-100 font-medium">
                    {metrics.schwarzschildRadius.toFixed(2)} M
                  </span>
                </div>
                <span className="text-slate-700" aria-hidden="true">
                  ·
                </span>
                <div className="flex items-baseline gap-1 whitespace-nowrap">
                  <span className="text-slate-500">r_+</span>
                  <span data-testid="metric-horizon" className="text-amber-400 font-medium">
                    {metrics.eventHorizonRadius.toFixed(2)} M
                  </span>
                </div>
                <span className="text-slate-700" aria-hidden="true">
                  ·
                </span>
                <div className="flex items-baseline gap-1 whitespace-nowrap">
                  <span className="text-slate-500">r_ph</span>
                  <span data-testid="metric-photon-sphere" className="text-sky-400 font-medium">
                    {metrics.photonSphereRadius.toFixed(2)} M
                  </span>
                </div>
                <span className="text-slate-700" aria-hidden="true">
                  ·
                </span>
                <div className="flex items-baseline gap-1 whitespace-nowrap">
                  <span className="text-slate-500">ISCO</span>
                  <span data-testid="metric-isco" className="text-slate-100 font-medium">
                    {metrics.iscoRadius.toFixed(2)} M
                  </span>
                </div>
                <span className="text-slate-700" aria-hidden="true">
                  ·
                </span>
                <div className="flex items-baseline gap-1 whitespace-nowrap">
                  <span className="text-slate-500">a/M</span>
                  <span data-testid="metric-spin" className="text-slate-200 font-medium">
                    {spin.toFixed(2)}
                  </span>
                </div>
                <span className="hidden 2xl:inline text-slate-700" aria-hidden="true">
                  ·
                </span>
                <div className="hidden 2xl:flex items-baseline gap-1 whitespace-nowrap">
                  <span className="text-slate-500">b_crit</span>
                  <span data-testid="metric-bcrit" className="text-amber-300 font-medium">
                    {(metrics.criticalImpactParam / metrics.schwarzschildRadius).toFixed(2)} r_s
                  </span>
                </div>
                <span className="hidden 2xl:inline text-slate-700" aria-hidden="true">
                  ·
                </span>
                <div className="hidden 2xl:flex items-baseline gap-1 whitespace-nowrap">
                  <span className="text-slate-500">L</span>
                  <span className="text-slate-200 font-medium">
                    {lensingStrength.toFixed(2)}x
                  </span>
                </div>
              </>
            )}
          </div>

          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            {sceneMode === 'blackhole' && (
              <button
                type="button"
                onClick={onToggleShooterVisible}
                aria-pressed={shooterVisible}
                aria-label={shooterVisible ? 'Hide photon shooter' : 'Show photon shooter'}
                title="Toggle Photon Shooter visibility (S)"
                className={`inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-sky-400 ${
                  shooterVisible
                    ? 'bg-sky-500/15 border-sky-500/45 text-sky-300 hover:bg-sky-500/22'
                    : 'bg-slate-800/80 border-slate-700/80 text-slate-200 hover:bg-slate-700/80'
                }`}
              >
                {shooterVisible ? (
                  <EyeOff className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                ) : (
                  <Eye className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                )}
                <span className="hidden sm:inline">
                  {shooterVisible ? 'Hide Shooter' : 'Show Shooter'}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={onToggleBgm}
              aria-pressed={bgmPlaying}
              aria-label={bgmPlaying ? 'Mute Docking BGM' : 'Play Docking BGM'}
              className={`inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400 ${
                bgmPlaying
                  ? 'bg-amber-500/18 border-amber-500/45 text-amber-300 hover:bg-amber-500/25'
                  : 'bg-slate-800/80 border-slate-700/80 text-slate-200 hover:bg-slate-700/80'
              }`}
            >
              {bgmPlaying ? (
                <Volume2 className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              ) : (
                <VolumeX className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              )}
              <span className="hidden sm:inline">
                {bgmPlaying ? 'BGM: On' : 'Docking BGM'}
              </span>
            </button>
            <button
              type="button"
              onClick={onTogglePause}
              aria-pressed={paused}
              aria-label={paused ? 'Resume simulation' : 'Pause simulation'}
              className="inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-md text-xs font-medium bg-slate-800/80 hover:bg-slate-700/80 text-slate-200 border border-slate-700/80 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              <span className="hidden md:inline">{paused ? 'Resume' : 'Pause'}</span>
            </button>
            <button
              type="button"
              onClick={onResetAll}
              aria-label="Reset simulation"
              className="inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-md text-xs font-medium bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Reset</span>
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
