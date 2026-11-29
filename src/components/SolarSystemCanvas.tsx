import { useEffect, useRef, useState } from 'react';
import {
  SOLAR_BODIES,
  SolarSystemCameraPreset,
  SolarSystemParams,
} from '../physics/solarSystem';
import {
  ProjectedSolarLabel,
  SolarSystemEngine,
  SolarSystemTelemetry,
} from '../scene/SolarSystemEngine';

interface SolarSystemCanvasProps {
  params: SolarSystemParams;
  activeCameraPreset: SolarSystemCameraPreset | null;
  onTelemetryUpdated?: (telemetry: SolarSystemTelemetry) => void;
  onCameraInteraction?: () => void;
}

const STATIC_LABELS = [
  ...SOLAR_BODIES.map((b) => ({
    id: b.id,
    name: b.name,
    detail: b.id === 'sun' ? '5,778 K' : `${b.semiMajorAxisAU.toFixed(2)} AU`,
    accentHex: b.accentHex,
  })),
  {
    id: 'moon',
    name: 'Moon',
    detail: '384,400 km',
    accentHex: '#cbd5e1',
  },
  {
    id: 'comet',
    name: 'Halley-Class Comet',
    detail: 'e = 0.74',
    accentHex: '#38bdf8',
  },
];

export function SolarSystemCanvas({
  params,
  activeCameraPreset,
  onTelemetryUpdated,
  onCameraInteraction,
}: SolarSystemCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SolarSystemEngine | null>(null);
  const labelRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [contextLost, setContextLost] = useState(false);

  const initialParamsRef = useRef(params);
  const onTelemetryUpdatedRef = useRef(onTelemetryUpdated);
  onTelemetryUpdatedRef.current = onTelemetryUpdated;
  const onCameraInteractionRef = useRef(onCameraInteraction);
  onCameraInteractionRef.current = onCameraInteraction;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const handleProjected = (items: ProjectedSolarLabel[]) => {
      const placed: Array<{ x: number; y: number }> = [];
      for (const item of items) {
        const el = labelRefs.current[item.id];
        if (!el) continue;
        if (!item.visible) {
          el.style.opacity = '0';
          continue;
        }
        let overlaps = false;
        for (const p of placed) {
          if (Math.abs(item.x - p.x) < 115 && Math.abs(item.y - p.y) < 24) {
            overlaps = true;
            break;
          }
        }
        if (overlaps && item.id !== 'sun' && item.id !== 'earth' && item.id !== 'saturn') {
          el.style.opacity = '0';
          continue;
        }
        placed.push({ x: item.x, y: item.y });
        el.style.opacity = '1';
        el.style.transform = `translate3d(${Math.round(item.x)}px, ${Math.round(item.y)}px, 0) translate(-50%, -100%)`;
      }
    };

    const engine = new SolarSystemEngine(container, initialParamsRef.current, {
      onLabelsProjected: handleProjected,
      onTelemetryUpdated: (t) => onTelemetryUpdatedRef.current?.(t),
      onCameraInteraction: () => onCameraInteractionRef.current?.(),
      onContextStatusChange: (lost) => setContextLost(lost),
    });

    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    engineRef.current?.updateParams(params);
  }, [params]);

  const initialCameraPresetRef = useRef(activeCameraPreset);

  useEffect(() => {
    if (activeCameraPreset && activeCameraPreset !== initialCameraPresetRef.current) {
      initialCameraPresetRef.current = activeCameraPreset;
      engineRef.current?.setCameraPreset(activeCameraPreset);
    }
  }, [activeCameraPreset]);

  return (
    <div className="fixed inset-0 z-0 bg-[#03050a]">
      <div
        ref={mountRef}
        data-testid="solarsystem-canvas-container"
        className="w-full h-full touch-none select-none cursor-grab active:cursor-grabbing"
      />

      {/* Lightweight direct-DOM projected planet callouts */}
      <div
        aria-hidden={!params.showLabels}
        className="pointer-events-none fixed inset-0 z-10 overflow-hidden"
      >
        {STATIC_LABELS.map((item) => (
          <div
            key={item.id}
            ref={(el) => {
              labelRefs.current[item.id] = el;
            }}
            style={{ opacity: 0, willChange: 'transform, opacity' }}
            className="absolute top-0 left-0 flex flex-col items-center pb-2 whitespace-nowrap transition-opacity duration-150"
          >
            <div className="px-2 py-0.5 rounded bg-[#050810]/76 border border-slate-700/65 text-[10.5px] leading-tight">
              <span className="font-semibold tracking-tight" style={{ color: item.accentHex }}>
                {item.name}
              </span>
              <span className="text-slate-600 mx-1">·</span>
              <span className="font-mono text-[10px] text-slate-400">{item.detail}</span>
            </div>
            <div className="w-px h-2 bg-slate-500/50" />
          </div>
        ))}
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
