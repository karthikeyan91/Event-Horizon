import { useEffect, useRef, useState } from 'react';
import { GalaxyMergerState } from '../physics/galaxyMerger';
import {
  getGalacticLandmarks,
  MilkyWayCameraPreset,
  MilkyWayParams,
} from '../physics/milkyWay';
import { MilkyWayEngine, ProjectedLandmark } from '../scene/MilkyWayEngine';

interface MilkyWayCanvasProps {
  params: MilkyWayParams;
  activeCameraPreset: MilkyWayCameraPreset | null;
  onEngineReady?: (engine: MilkyWayEngine) => void;
  onMergerStateUpdated?: (state: GalaxyMergerState) => void;
  onCameraInteraction?: () => void;
}

const STATIC_LANDMARKS = [
  ...getGalacticLandmarks(),
  {
    id: 'mw-core',
    label: 'Milky Way',
    detail: '1.15T M☉ · SBbc',
    position: [0, 0, 0] as [number, number, number],
    accent: 'gold' as const,
  },
  {
    id: 'm31-core',
    label: 'Andromeda (M31)',
    detail: '1.50T M☉ · SA(s)b',
    position: [0, 0, 0] as [number, number, number],
    accent: 'cyan' as const,
  },
  {
    id: 'milkomeda',
    label: 'Milkomeda Remnant',
    detail: '2.65T M☉ · Giant Elliptical',
    position: [0, 0, 0] as [number, number, number],
    accent: 'rose' as const,
  },
];

export function MilkyWayCanvas({
  params,
  activeCameraPreset,
  onEngineReady,
  onMergerStateUpdated,
  onCameraInteraction,
}: MilkyWayCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<MilkyWayEngine | null>(null);
  const labelRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [contextLost, setContextLost] = useState(false);

  const initialParamsRef = useRef(params);
  const onEngineReadyRef = useRef(onEngineReady);
  onEngineReadyRef.current = onEngineReady;
  const onMergerStateUpdatedRef = useRef(onMergerStateUpdated);
  onMergerStateUpdatedRef.current = onMergerStateUpdated;
  const onCameraInteractionRef = useRef(onCameraInteraction);
  onCameraInteractionRef.current = onCameraInteraction;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const handleProjected = (items: ProjectedLandmark[]) => {
      // Greedy screen-space de-overlap so Edge-On view never stacks landmark badges on top of each other
      const placed: Array<{ x: number; y: number }> = [];
      for (const item of items) {
        const el = labelRefs.current[item.id];
        if (!el) continue;
        if (!item.visible) {
          el.style.opacity = '0';
          continue;
        }
        let yAdj = item.y;
        let overlaps = false;
        for (const p of placed) {
          if (Math.abs(item.x - p.x) < 175 && Math.abs(yAdj - p.y) < 30) {
            overlaps = true;
            break;
          }
        }
        if (overlaps) {
          // Secondary spiral arm tags yield cleanly in Edge-On view rather than colliding with Core/Solar System
          if (item.id === 'perseus' || item.id === 'scutum') {
            el.style.opacity = '0';
            continue;
          }
          yAdj -= 34;
        }
        placed.push({ x: item.x, y: yAdj });
        el.style.opacity = '1';
        el.style.transform = `translate3d(${Math.round(item.x)}px, ${Math.round(yAdj)}px, 0) translate(-50%, -100%)`;
      }
    };

    const engine = new MilkyWayEngine(container, initialParamsRef.current, {
      onLandmarksProjected: handleProjected,
      onMergerStateUpdated: (state) => onMergerStateUpdatedRef.current?.(state),
      onCameraInteraction: () => onCameraInteractionRef.current?.(),
      onContextStatusChange: (lost) => setContextLost(lost),
    });

    engineRef.current = engine;
    onEngineReadyRef.current?.(engine);

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    engineRef.current?.updateParams(params);
  }, [params]);

  useEffect(() => {
    if (activeCameraPreset) {
      engineRef.current?.setCameraPreset(activeCameraPreset);
    }
  }, [activeCameraPreset]);

  return (
    <div className="fixed inset-0 z-0 bg-[#03050a]">
      <div
        ref={mountRef}
        data-testid="milkyway-canvas-container"
        className="w-full h-full touch-none select-none cursor-grab active:cursor-grabbing"
      />

      {/* Lightweight direct-DOM projected landmark callouts (zero React re-renders per frame) */}
      <div
        aria-hidden={!params.showLabels}
        className="pointer-events-none fixed inset-0 z-10 overflow-hidden"
      >
        {STATIC_LANDMARKS.map((lm) => {
          const accentText =
            lm.accent === 'gold'
              ? 'text-amber-300'
              : lm.accent === 'cyan'
                ? 'text-sky-300'
                : lm.accent === 'rose'
                  ? 'text-rose-300'
                  : 'text-slate-200';
          const stemColor =
            lm.accent === 'gold'
              ? 'bg-amber-400/55'
              : lm.accent === 'cyan'
                ? 'bg-sky-400/65'
                : lm.accent === 'rose'
                  ? 'bg-rose-400/55'
                  : 'bg-slate-400/50';
          const dotColor =
            lm.accent === 'gold'
              ? 'bg-amber-300'
              : lm.accent === 'cyan'
                ? 'bg-sky-300'
                : lm.accent === 'rose'
                  ? 'bg-rose-300'
                  : 'bg-slate-300';
          const extraLift =
            lm.id === 'sgra' || lm.id === 'mw-core' || lm.id === 'm31-core' || lm.id === 'milkomeda'
              ? 'pb-7'
              : 'pb-3';
          return (
            <div
              key={lm.id}
              ref={(el) => {
                labelRefs.current[lm.id] = el;
              }}
              style={{ opacity: 0, willChange: 'transform, opacity' }}
              className={`absolute top-0 left-0 flex flex-col items-center ${extraLift} whitespace-nowrap transition-opacity duration-150`}
            >
              <div className="px-2 py-0.5 rounded bg-[#050810]/76 border border-slate-700/65 text-[10.5px] leading-tight">
                <span className={`font-semibold tracking-tight ${accentText}`}>{lm.label}</span>
                <span className="text-slate-600 mx-1">·</span>
                <span className="font-mono text-[10px] text-slate-400">{lm.detail}</span>
              </div>
              <div className={`w-px h-3 ${stemColor}`} />
              <div className={`w-1.5 h-1.5 rounded-full ${dotColor}`} />
            </div>
          );
        })}
      </div>

      {contextLost && (
        <div
          role="alert"
          className="absolute inset-0 flex items-center justify-center bg-[#03050a]/95 text-slate-200 p-6"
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
