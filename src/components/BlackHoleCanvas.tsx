import { useEffect, useRef, useState } from 'react';
import { BinaryMergerState } from '../physics/binaryMerger';
import { BlackHoleParams, CameraPreset } from '../physics/blackHolePhysics';
import { PhotonTrajectory } from '../physics/geodesics';
import {
  BlackHoleEngine,
  DraggedShooterAngles,
  ShooterConfig,
  ShooterDragMode,
} from '../scene/BlackHoleEngine';

interface BlackHoleCanvasProps {
  params: BlackHoleParams;
  shooterConfig: ShooterConfig;
  sliderRevision: number;
  onEngineReady: (engine: BlackHoleEngine) => void;
  onPhotonFired: (trajectories: PhotonTrajectory[]) => void;
  onPreviewUpdated: (preview: PhotonTrajectory) => void;
  onShooterDragged: (angles: DraggedShooterAngles) => void;
  onDragStateChange: (dragMode: ShooterDragMode, hoverMode: ShooterDragMode) => void;
  onBinaryStateUpdated: (state: BinaryMergerState) => void;
  onMergerCoalescence: () => void;
  activeCameraPreset: CameraPreset | null;
}

export function BlackHoleCanvas({
  params,
  shooterConfig,
  sliderRevision,
  onEngineReady,
  onPhotonFired,
  onPreviewUpdated,
  onShooterDragged,
  onDragStateChange,
  onBinaryStateUpdated,
  onMergerCoalescence,
  activeCameraPreset,
}: BlackHoleCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<BlackHoleEngine | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [dragMode, setDragMode] = useState<ShooterDragMode>('idle');
  const [hoverMode, setHoverMode] = useState<ShooterDragMode>('idle');

  const onPhotonFiredRef = useRef(onPhotonFired);
  onPhotonFiredRef.current = onPhotonFired;

  const onPreviewUpdatedRef = useRef(onPreviewUpdated);
  onPreviewUpdatedRef.current = onPreviewUpdated;

  const onShooterDraggedRef = useRef(onShooterDragged);
  onShooterDraggedRef.current = onShooterDragged;

  const onDragStateChangeRef = useRef(onDragStateChange);
  onDragStateChangeRef.current = onDragStateChange;

  const onBinaryStateUpdatedRef = useRef(onBinaryStateUpdated);
  onBinaryStateUpdatedRef.current = onBinaryStateUpdated;

  const onMergerCoalescenceRef = useRef(onMergerCoalescence);
  onMergerCoalescenceRef.current = onMergerCoalescence;

  const onEngineReadyRef = useRef(onEngineReady);
  onEngineReadyRef.current = onEngineReady;

  const initialParamsRef = useRef(params);
  const initialShooterRef = useRef(shooterConfig);
  const lastSliderRevisionRef = useRef(sliderRevision);
  const lastClickToShootRef = useRef(shooterConfig.clickToShoot);
  const lastEnabledRef = useRef(shooterConfig.enabled);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new BlackHoleEngine(
      container,
      initialParamsRef.current,
      initialShooterRef.current,
      {
        onPhotonFired: (traces) => onPhotonFiredRef.current(traces),
        onPreviewUpdated: (preview) => onPreviewUpdatedRef.current(preview),
        onShooterDragged: (angles) => onShooterDraggedRef.current(angles),
        onDragStateChange: (nextDrag, nextHover) => {
          setDragMode(nextDrag);
          setHoverMode(nextHover);
          onDragStateChangeRef.current(nextDrag, nextHover);
        },
        onBinaryStateUpdated: (state) => onBinaryStateUpdatedRef.current(state),
        onMergerCoalescence: () => onMergerCoalescenceRef.current(),
        onContextStatusChange: (lost) => setContextLost(lost),
      }
    );

    engineRef.current = engine;
    onEngineReadyRef.current(engine);

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    engineRef.current?.updateParams(params);
  }, [params]);

  useEffect(() => {
    const fromSlider = sliderRevision !== lastSliderRevisionRef.current;
    const clickChanged = shooterConfig.clickToShoot !== lastClickToShootRef.current;
    const enabledChanged = shooterConfig.enabled !== lastEnabledRef.current;
    lastSliderRevisionRef.current = sliderRevision;
    lastClickToShootRef.current = shooterConfig.clickToShoot;
    lastEnabledRef.current = shooterConfig.enabled;

    if (fromSlider) {
      engineRef.current?.updateShooterConfig(shooterConfig, true);
    } else if (clickChanged || enabledChanged) {
      engineRef.current?.updateShooterConfig(shooterConfig, false);
    }
  }, [shooterConfig, sliderRevision]);

  useEffect(() => {
    if (activeCameraPreset) {
      engineRef.current?.setCameraPreset(activeCameraPreset);
    }
  }, [activeCameraPreset]);

  const cursorClass = !shooterConfig.enabled
    ? 'cursor-grab active:cursor-grabbing'
    : dragMode !== 'idle'
      ? 'cursor-grabbing'
      : hoverMode !== 'idle'
        ? 'cursor-grab'
        : shooterConfig.clickToShoot
          ? 'cursor-crosshair'
          : 'cursor-grab active:cursor-grabbing';

  return (
    <div className="fixed inset-0 z-0 bg-[#05070B]">
      <div
        ref={mountRef}
        data-testid="blackhole-canvas-container"
        data-drag-mode={dragMode}
        data-hover-mode={hoverMode}
        className={`w-full h-full touch-none select-none ${cursorClass}`}
      />
      {contextLost && (
        <div
          role="alert"
          className="absolute inset-0 flex items-center justify-center bg-[#05070B]/95 text-slate-200 p-6"
        >
          <div className="max-w-md border border-slate-800 bg-[#0b1019] rounded-lg p-6 text-center">
            <h2 className="text-base font-semibold text-white mb-2">
              WebGL Context Interrupted
            </h2>
            <p className="text-sm text-slate-400">
              Graphics rendering was temporarily suspended by the browser. Waiting for GPU context restoration.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
