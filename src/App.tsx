import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BgmMode,
  computeMusicalTension,
  InterstellarDockingBgm,
} from './audio/dockingBgm';
import { BlackHoleCanvas } from './components/BlackHoleCanvas';
import { ControlDock, DockTab } from './components/ControlDock';
import { MilkyWayCanvas } from './components/MilkyWayCanvas';
import { MilkyWayDock, MilkyWayDockTab } from './components/MilkyWayDock';
import { SolarSystemCanvas } from './components/SolarSystemCanvas';
import { SolarSystemDock, SolarSystemDockTab } from './components/SolarSystemDock';
import { SceneMode, TopTelemetryBar } from './components/TopTelemetryBar';
import { BinaryMergerState } from './physics/binaryMerger';
import {
  BLACK_HOLE_PRESETS,
  BlackHoleParams,
  BlackHolePreset,
  CAMERA_PRESETS,
  CameraPreset,
  computeBlackHoleMetrics,
  DEFAULT_BLACK_HOLE_PARAMS,
} from './physics/blackHolePhysics';
import { GalaxyMergerState } from './physics/galaxyMerger';
import { PhotonTrajectory } from './physics/geodesics';
import {
  computeMilkyWayMetrics,
  DEFAULT_MILKY_WAY_PARAMS,
  MILKY_WAY_CAMERA_PRESETS,
  MILKY_WAY_PRESETS,
  MilkyWayCameraPreset,
  MilkyWayParams,
  MilkyWayPreset,
} from './physics/milkyWay';
import {
  DEFAULT_SOLAR_SYSTEM_PARAMS,
  getSolarBodyById,
  PlanetId,
  SOLAR_SYSTEM_CAMERA_PRESETS,
  SolarSystemCameraPreset,
  SolarSystemParams,
} from './physics/solarSystem';
import {
  BlackHoleEngine,
  DraggedShooterAngles,
  ShooterConfig,
  ShooterDragMode,
} from './scene/BlackHoleEngine';
import { MilkyWayEngine } from './scene/MilkyWayEngine';
import { SolarSystemTelemetry } from './scene/SolarSystemEngine';

const DEFAULT_SHOOTER_CONFIG: ShooterConfig = {
  enabled: false,
  impactParamRs: 2.66,
  elevationDeg: 18,
  azimuthDeg: -10,
  launchDistanceRs: 4.35,
  clickToShoot: true,
};

export default function App() {
  const [sceneMode, setSceneMode] = useState<SceneMode>('blackhole');

  // Black Hole state
  const [params, setParams] = useState<BlackHoleParams>(DEFAULT_BLACK_HOLE_PARAMS);
  const [activePresetId, setActivePresetId] = useState<string | null>('gargantua');
  const [shooterConfig, setShooterConfig] = useState<ShooterConfig>(DEFAULT_SHOOTER_CONFIG);
  const [sliderRevision, setSliderRevision] = useState(0);
  const [activeTab, setActiveTab] = useState<DockTab>('horizon');
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [photonHistory, setPhotonHistory] = useState<PhotonTrajectory[]>([]);
  const [previewTrajectory, setPreviewTrajectory] = useState<PhotonTrajectory | null>(null);
  const [dragMode, setDragMode] = useState<ShooterDragMode>('idle');
  const [binaryState, setBinaryState] = useState<BinaryMergerState | null>(null);
  const [activeCameraPreset, setActiveCameraPreset] = useState<CameraPreset | null>(
    CAMERA_PRESETS[0]
  );
  const [activeCameraId, setActiveCameraId] = useState<string | null>(CAMERA_PRESETS[0].id);

  // Milky Way Galaxy state
  const [mwParams, setMwParams] = useState<MilkyWayParams>(DEFAULT_MILKY_WAY_PARAMS);
  const [mwPresetId, setMwPresetId] = useState<string | null>(MILKY_WAY_PRESETS[0].id);
  const [mwTab, setMwTab] = useState<MilkyWayDockTab>('structure');
  const [mwCameraPreset, setMwCameraPreset] = useState<MilkyWayCameraPreset | null>(
    MILKY_WAY_CAMERA_PRESETS[0]
  );
  const [mwCameraId, setMwCameraId] = useState<string | null>(MILKY_WAY_CAMERA_PRESETS[0].id);
  const [galaxyMergerState, setGalaxyMergerState] = useState<GalaxyMergerState | null>(null);

  // Solar System state
  const [solarParams, setSolarParams] = useState<SolarSystemParams>(DEFAULT_SOLAR_SYSTEM_PARAMS);
  const [solarTab, setSolarTab] = useState<SolarSystemDockTab>('planets');
  const [solarCameraPreset, setSolarCameraPreset] = useState<SolarSystemCameraPreset | null>(
    SOLAR_SYSTEM_CAMERA_PRESETS[0]
  );
  const [solarCameraId, setSolarCameraId] = useState<string | null>(
    SOLAR_SYSTEM_CAMERA_PRESETS[0].id
  );
  const [solarTelemetry, setSolarTelemetry] = useState<SolarSystemTelemetry | null>(null);

  // Interstellar Docking BGM state
  const [bgmPlaying, setBgmPlaying] = useState(false);
  const [bgmVolume, setBgmVolume] = useState(0.68);
  const [bgmMode, setBgmMode] = useState<BgmMode>('docking');

  const engineRef = useRef<BlackHoleEngine | null>(null);
  const mwEngineRef = useRef<MilkyWayEngine | null>(null);
  const bgmRef = useRef<InterstellarDockingBgm | null>(null);
  const shooterEnabledRef = useRef(shooterConfig.enabled);
  shooterEnabledRef.current = shooterConfig.enabled;
  const sceneModeRef = useRef<SceneMode>(sceneMode);
  sceneModeRef.current = sceneMode;

  useEffect(() => {
    const bgm = new InterstellarDockingBgm();
    bgmRef.current = bgm;
    return () => {
      bgm.dispose();
      bgmRef.current = null;
    };
  }, []);

  // Dynamically modulate pipe organ tension with active scene parameters
  useEffect(() => {
    if (sceneMode === 'solarsystem') {
      const speedFactor = Math.min(0.35, (solarParams.timeScaleDaysPerSec / 120) * 0.35);
      const cometBoost = solarParams.showComet ? 0.2 : 0;
      bgmRef.current?.setIntensity(Math.min(1, 0.34 + speedFactor + cometBoost));
      return;
    }
    if (sceneMode === 'milkyway') {
      const tidalBoost =
        mwParams.andromedaMerger && galaxyMergerState
          ? galaxyMergerState.tidalStrength * 0.35 + galaxyMergerState.starburstIntensity * 0.25
          : 0;
      const mwTension = Math.min(1, 0.35 + mwParams.coreBrightness * 0.22 + tidalBoost);
      bgmRef.current?.setIntensity(mwTension);
      return;
    }
    const baseTension = computeMusicalTension(params.spin, params.lensingStrength);
    const mergerBoost = params.binaryMerger && binaryState ? binaryState.gwStrain * 0.45 : 0;
    bgmRef.current?.setIntensity(Math.min(1, baseTension + mergerBoost));
  }, [
    sceneMode,
    params.spin,
    params.lensingStrength,
    params.binaryMerger,
    binaryState,
    mwParams.coreBrightness,
    mwParams.andromedaMerger,
    galaxyMergerState,
    solarParams.timeScaleDaysPerSec,
    solarParams.showComet,
  ]);

  useEffect(() => {
    bgmRef.current?.setVolume(bgmVolume);
  }, [bgmVolume]);

  useEffect(() => {
    bgmRef.current?.setMode(bgmMode);
  }, [bgmMode]);

  const handleToggleBgm = useCallback(() => {
    const bgm = bgmRef.current;
    if (!bgm) return;
    setBgmPlaying((prev) => {
      if (prev) {
        bgm.stop();
        return false;
      }
      const started = bgm.start();
      return started;
    });
  }, []);

  const metrics = useMemo(() => computeBlackHoleMetrics(params), [params]);
  const milkyWayMetrics = useMemo(() => computeMilkyWayMetrics(mwParams), [mwParams]);
  const solarFocusedBody = useMemo(
    () => getSolarBodyById(solarParams.focusedBodyId),
    [solarParams.focusedBodyId]
  );

  const handleEngineReady = useCallback((engine: BlackHoleEngine) => {
    engineRef.current = engine;
  }, []);

  const handlePhotonFired = useCallback((trajectories: PhotonTrajectory[]) => {
    setPhotonHistory((prev) => [...trajectories.reverse(), ...prev].slice(0, 32));
    if (trajectories.length > 0) {
      const lead = trajectories[0];
      const captured = lead.fate === 'captured' || lead.fate === 'orbited-captured';
      bgmRef.current?.triggerPhotonCue(captured);
    }
  }, []);

  const handleUpdateParam = useCallback(
    <K extends keyof BlackHoleParams>(key: K, value: BlackHoleParams[K]) => {
      setActivePresetId(null);
      setParams((prev) => ({ ...prev, [key]: value }));
    },
    []
  );

  const handleSelectPreset = useCallback((preset: BlackHolePreset) => {
    setActivePresetId(preset.id);
    setParams((prev) => ({ ...prev, ...preset.params, binaryMerger: false }));
  }, []);

  const handleToggleBinaryMerger = useCallback((enabled: boolean) => {
    setParams((prev) => ({
      ...prev,
      binaryMerger: enabled,
      paused: enabled ? false : prev.paused,
    }));
    if (!enabled) {
      setBinaryState(null);
    }
  }, []);

  const handleScrubMerger = useCallback((progress: number) => {
    engineRef.current?.setMergerProgress(progress);
  }, []);

  const handleReplayMerger = useCallback(() => {
    setParams((prev) => ({ ...prev, paused: false }));
    engineRef.current?.replayMerger();
  }, []);

  const handleBinaryStateUpdated = useCallback((state: BinaryMergerState) => {
    setBinaryState(state);
  }, []);

  const handleMergerCoalescence = useCallback(() => {
    bgmRef.current?.triggerPhotonCue(true);
  }, []);

  const handleUpdateShooter = useCallback(
    <K extends keyof ShooterConfig>(key: K, value: ShooterConfig[K]) => {
      setShooterConfig((prev) => ({ ...prev, [key]: value }));
      if (key !== 'clickToShoot' && key !== 'enabled') {
        setSliderRevision((rev) => rev + 1);
      }
    },
    []
  );

  const handleToggleShooterVisible = useCallback(() => {
    setShooterConfig((prev) => ({ ...prev, enabled: !prev.enabled }));
  }, []);

  const handleShooterDragged = useCallback((angles: DraggedShooterAngles) => {
    setShooterConfig((prev) => ({
      ...prev,
      impactParamRs: angles.impactParamRs,
      elevationDeg: angles.elevationDeg,
      azimuthDeg: angles.azimuthDeg,
      launchDistanceRs: angles.launchDistanceRs,
    }));
  }, []);

  const handlePreviewUpdated = useCallback((preview: PhotonTrajectory) => {
    setPreviewTrajectory(preview);
  }, []);

  const handleDragStateChange = useCallback((nextDrag: ShooterDragMode) => {
    setDragMode(nextDrag);
  }, []);

  const handleFireSingle = useCallback(() => {
    engineRef.current?.fireSinglePhoton();
  }, []);

  const handleFireBurst = useCallback(() => {
    engineRef.current?.firePhotonBurst();
  }, []);

  const handleClearPhotons = useCallback(() => {
    engineRef.current?.clearPhotons();
    setPhotonHistory([]);
  }, []);

  const handleSelectCamera = useCallback((preset: CameraPreset) => {
    setActiveCameraId(preset.id);
    setActiveCameraPreset({ ...preset });
  }, []);

  // Milky Way handlers
  const handleMwEngineReady = useCallback((engine: MilkyWayEngine) => {
    mwEngineRef.current = engine;
  }, []);

  const handleUpdateMwParam = useCallback(
    <K extends keyof MilkyWayParams>(key: K, value: MilkyWayParams[K]) => {
      setMwPresetId(null);
      setMwParams((prev) => ({ ...prev, [key]: value }));
    },
    []
  );

  const handleSelectMwPreset = useCallback((preset: MilkyWayPreset) => {
    setMwPresetId(preset.id);
    setMwParams((prev) => ({ ...prev, ...preset.params, andromedaMerger: false }));
    setGalaxyMergerState(null);
  }, []);

  const handleToggleAndromedaMerger = useCallback((enabled: boolean) => {
    setMwParams((prev) => ({
      ...prev,
      andromedaMerger: enabled,
      paused: enabled ? false : prev.paused,
    }));
    if (enabled) {
      setMwCameraId('merger-wide');
    } else {
      setGalaxyMergerState(null);
      setMwCameraId(MILKY_WAY_CAMERA_PRESETS[0].id);
    }
  }, []);

  const handleScrubGalaxyMerger = useCallback((progress: number) => {
    mwEngineRef.current?.setMergerProgress(progress);
  }, []);

  const handleReplayGalaxyMerger = useCallback(() => {
    setMwParams((prev) => ({ ...prev, paused: false }));
    mwEngineRef.current?.replayMerger();
  }, []);

  const handleSelectMwCamera = useCallback((preset: MilkyWayCameraPreset) => {
    setMwCameraId(preset.id);
    setMwCameraPreset({ ...preset });
  }, []);

  // Solar System handlers
  const handleUpdateSolarParam = useCallback(
    <K extends keyof SolarSystemParams>(key: K, value: SolarSystemParams[K]) => {
      setSolarParams((prev) => ({ ...prev, [key]: value }));
    },
    []
  );

  const handleSelectSolarBody = useCallback((bodyId: PlanetId) => {
    setSolarParams((prev) => ({ ...prev, focusedBodyId: bodyId }));
    setSolarCameraId(bodyId === 'sun' ? 'overview' : null);
  }, []);

  const handleSelectSolarCamera = useCallback((preset: SolarSystemCameraPreset) => {
    setSolarCameraId(preset.id);
    if (preset.focusBodyId) {
      setSolarParams((prev) => ({ ...prev, focusedBodyId: preset.focusBodyId! }));
    }
    setSolarCameraPreset({ ...preset });
  }, []);

  const handleTogglePause = useCallback(() => {
    if (sceneModeRef.current === 'solarsystem') {
      setSolarParams((prev) => ({ ...prev, paused: !prev.paused }));
    } else if (sceneModeRef.current === 'milkyway') {
      setMwParams((prev) => ({ ...prev, paused: !prev.paused }));
    } else {
      setParams((prev) => ({ ...prev, paused: !prev.paused }));
    }
  }, []);

  const handleResetAll = useCallback(() => {
    if (sceneModeRef.current === 'solarsystem') {
      setSolarParams(DEFAULT_SOLAR_SYSTEM_PARAMS);
      setSolarCameraId(SOLAR_SYSTEM_CAMERA_PRESETS[0].id);
      setSolarCameraPreset({ ...SOLAR_SYSTEM_CAMERA_PRESETS[0] });
      return;
    }
    if (sceneModeRef.current === 'milkyway') {
      setMwParams(DEFAULT_MILKY_WAY_PARAMS);
      setMwPresetId(MILKY_WAY_PRESETS[0].id);
      setGalaxyMergerState(null);
      setMwCameraId(MILKY_WAY_CAMERA_PRESETS[0].id);
      setMwCameraPreset({ ...MILKY_WAY_CAMERA_PRESETS[0] });
      return;
    }
    setParams(DEFAULT_BLACK_HOLE_PARAMS);
    setActivePresetId(BLACK_HOLE_PRESETS[0].id);
    setShooterConfig(DEFAULT_SHOOTER_CONFIG);
    setSliderRevision((rev) => rev + 1);
    setBinaryState(null);
    setActiveCameraId(CAMERA_PRESETS[0].id);
    setActiveCameraPreset({ ...CAMERA_PRESETS[0] });
    engineRef.current?.clearPhotons();
    setPhotonHistory([]);
  }, []);

  // Global keyboard shortcuts: Space (fire photon), B (7-ray burst), S (hide/show shooter), H (toggle dock), P (pause), M (BGM)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }
      if (e.code === 'Space') {
        if (sceneModeRef.current !== 'blackhole') return;
        e.preventDefault();
        if (!shooterEnabledRef.current) return;
        engineRef.current?.fireSinglePhoton();
      } else if (e.key === 'b' || e.key === 'B') {
        if (sceneModeRef.current !== 'blackhole' || !shooterEnabledRef.current) return;
        engineRef.current?.firePhotonBurst();
      } else if (e.key === 's' || e.key === 'S') {
        if (sceneModeRef.current !== 'blackhole') return;
        handleToggleShooterVisible();
      } else if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((prev) => !prev);
      } else if (e.key === 'p' || e.key === 'P') {
        handleTogglePause();
      } else if (e.key === 'm' || e.key === 'M') {
        handleToggleBgm();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleToggleBgm, handleTogglePause, handleToggleShooterVisible]);

  const activePaused =
    sceneMode === 'solarsystem'
      ? solarParams.paused
      : sceneMode === 'milkyway'
        ? mwParams.paused
        : params.paused;

  return (
    <main
      className="relative w-screen h-screen overflow-hidden bg-[#05070B]"
      data-scene-mode={sceneMode}
      data-paused={activePaused ? 'true' : 'false'}
      data-bgm-playing={bgmPlaying ? 'true' : 'false'}
      data-photons-fired={photonHistory.length}
      data-shooter-enabled={shooterConfig.enabled ? 'true' : 'false'}
      data-shooter-drag={dragMode}
      data-impact-rs={shooterConfig.impactParamRs.toFixed(2)}
      data-binary-merger={params.binaryMerger ? 'true' : 'false'}
      data-merger-phase={binaryState?.phase ?? 'none'}
      data-galaxy-merger={mwParams.andromedaMerger ? 'true' : 'false'}
      data-galaxy-merger-phase={galaxyMergerState?.phase ?? 'none'}
      data-solar-focus={solarParams.focusedBodyId}
      data-solar-comet={solarParams.showComet ? 'true' : 'false'}
    >
      {sceneMode === 'blackhole' ? (
        <BlackHoleCanvas
          params={params}
          shooterConfig={shooterConfig}
          sliderRevision={sliderRevision}
          onEngineReady={handleEngineReady}
          onPhotonFired={handlePhotonFired}
          onPreviewUpdated={handlePreviewUpdated}
          onShooterDragged={handleShooterDragged}
          onDragStateChange={handleDragStateChange}
          onBinaryStateUpdated={handleBinaryStateUpdated}
          onMergerCoalescence={handleMergerCoalescence}
          activeCameraPreset={activeCameraPreset}
        />
      ) : sceneMode === 'milkyway' ? (
        <MilkyWayCanvas
          params={mwParams}
          activeCameraPreset={mwCameraPreset}
          onEngineReady={handleMwEngineReady}
          onMergerStateUpdated={setGalaxyMergerState}
          onCameraInteraction={() => setMwCameraId(null)}
        />
      ) : (
        <SolarSystemCanvas
          params={solarParams}
          activeCameraPreset={solarCameraPreset}
          onTelemetryUpdated={setSolarTelemetry}
          onCameraInteraction={() => setSolarCameraId(null)}
        />
      )}

      <TopTelemetryBar
        sceneMode={sceneMode}
        onSceneModeChange={setSceneMode}
        metrics={metrics}
        milkyWayMetrics={milkyWayMetrics}
        solarFocusedBody={solarFocusedBody}
        solarTelemetry={solarTelemetry}
        solarPlanetScale={solarParams.planetScale}
        spin={params.spin}
        lensingStrength={params.lensingStrength}
        binaryMerger={params.binaryMerger}
        binaryState={binaryState}
        andromedaMerger={mwParams.andromedaMerger}
        galaxyMergerState={galaxyMergerState}
        shooterVisible={shooterConfig.enabled}
        onToggleShooterVisible={handleToggleShooterVisible}
        paused={activePaused}
        bgmPlaying={bgmPlaying}
        onToggleBgm={handleToggleBgm}
        onTogglePause={handleTogglePause}
        onResetAll={handleResetAll}
      />

      {sceneMode === 'blackhole' ? (
        <ControlDock
          activeTab={activeTab}
          onTabChange={setActiveTab}
          collapsed={dockCollapsed}
          onToggleCollapse={() => setDockCollapsed((prev) => !prev)}
          params={params}
          metrics={metrics}
          activePresetId={activePresetId}
          onSelectPreset={handleSelectPreset}
          onUpdateParam={handleUpdateParam}
          shooterConfig={shooterConfig}
          onUpdateShooter={handleUpdateShooter}
          onFireSingle={handleFireSingle}
          onFireBurst={handleFireBurst}
          onClearPhotons={handleClearPhotons}
          photonHistory={photonHistory}
          previewTrajectory={previewTrajectory}
          dragMode={dragMode}
          binaryState={binaryState}
          onToggleBinaryMerger={handleToggleBinaryMerger}
          onScrubMerger={handleScrubMerger}
          onReplayMerger={handleReplayMerger}
          activeCameraId={activeCameraId}
          onSelectCamera={handleSelectCamera}
          bgmPlaying={bgmPlaying}
          bgmVolume={bgmVolume}
          bgmMode={bgmMode}
          onToggleBgm={handleToggleBgm}
          onBgmVolumeChange={setBgmVolume}
          onBgmModeChange={setBgmMode}
        />
      ) : sceneMode === 'milkyway' ? (
        <MilkyWayDock
          activeTab={mwTab}
          onTabChange={setMwTab}
          collapsed={dockCollapsed}
          onToggleCollapse={() => setDockCollapsed((prev) => !prev)}
          params={mwParams}
          activePresetId={mwPresetId}
          onSelectPreset={handleSelectMwPreset}
          onUpdateParam={handleUpdateMwParam}
          mergerState={galaxyMergerState}
          onToggleAndromedaMerger={handleToggleAndromedaMerger}
          onScrubMerger={handleScrubGalaxyMerger}
          onReplayMerger={handleReplayGalaxyMerger}
          activeCameraId={mwCameraId}
          onSelectCamera={handleSelectMwCamera}
          bgmPlaying={bgmPlaying}
          bgmVolume={bgmVolume}
          bgmMode={bgmMode}
          onToggleBgm={handleToggleBgm}
          onBgmVolumeChange={setBgmVolume}
          onBgmModeChange={setBgmMode}
        />
      ) : (
        <SolarSystemDock
          activeTab={solarTab}
          onTabChange={setSolarTab}
          collapsed={dockCollapsed}
          onToggleCollapse={() => setDockCollapsed((prev) => !prev)}
          params={solarParams}
          onUpdateParam={handleUpdateSolarParam}
          onSelectBody={handleSelectSolarBody}
          activeCameraId={solarCameraId}
          onSelectCamera={handleSelectSolarCamera}
          bgmPlaying={bgmPlaying}
          bgmVolume={bgmVolume}
          bgmMode={bgmMode}
          onToggleBgm={handleToggleBgm}
          onBgmVolumeChange={setBgmVolume}
          onBgmModeChange={setBgmMode}
        />
      )}
    </main>
  );
}
