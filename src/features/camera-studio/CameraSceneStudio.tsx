import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Aperture, Camera, Check, Plus, Trash2 } from 'lucide-react';
import * as THREE from 'three';
import type { CameraSceneConfig, CameraSceneShotConfig } from '../../types/studio';
import { useUiLanguage, translateUiText } from '../../lib/i18n';

interface CameraSceneStudioProps {
  config?: CameraSceneConfig;
  onChange: (config: CameraSceneConfig) => void;
}

const DEFAULT_SHOT: CameraSceneShotConfig = {
  id: 'camera-front', name: 'Front / 50mm', azimuthDeg: 0, elevationDeg: 8, distanceM: 5.5, focalLengthMm: 50,
};
const LENSES = [
  { value: 18, label: 'Wide · 18mm' },
  { value: 24, label: 'Ultra-wide · 24mm' },
  { value: 35, label: 'Cinematic · 35mm' },
  { value: 50, label: 'Natural · 50mm' },
  { value: 85, label: 'Portrait · 85mm' },
  { value: 135, label: 'Telephoto · 135mm' },
];
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const horizontalFov = (mm: number) => 2 * Math.atan(35 / (2 * mm)) * 180 / Math.PI;

function makeScene(engine: any) {
  const T = engine;
  const scene = new T.Scene();
  scene.background = new T.Color(0x080b14);
  scene.fog = new T.Fog(0x080b14, 14, 34);
  scene.add(new T.HemisphereLight(0xb9d2ff, 0x151b2d, 2.15));

  const key = new T.DirectionalLight(0xffe6c6, 3.2);
  key.position.set(4.5, 7, 5);
  scene.add(key);
  const fill = new T.PointLight(0x6e8dff, 28, 12, 2);
  fill.position.set(-4, 3.3, 2.6);
  scene.add(fill);
  const rim = new T.SpotLight(0xb58cff, 90, 18, Math.PI / 5, 0.45, 1.5);
  rim.position.set(1.5, 5.2, -4.5);
  rim.target.position.set(0, 1.2, 0);
  scene.add(rim, rim.target);

  const floor = new T.Mesh(new T.PlaneGeometry(50, 50), new T.MeshStandardMaterial({ color: 0x0e1421, roughness: 0.88, metalness: 0.08 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.035;
  scene.add(floor);
  const grid = new T.GridHelper(24, 48, 0x354260, 0x1b2941);
  grid.position.y = -0.015;
  scene.add(grid);
  const plinth = new T.Mesh(new T.CylinderGeometry(0.86, 0.9, 0.075, 72), new T.MeshStandardMaterial({ color: 0x202c42, roughness: 0.52, metalness: 0.55 }));
  plinth.position.y = 0.01;
  scene.add(plinth);
  const ring = new T.Mesh(new T.TorusGeometry(0.93, 0.012, 8, 96), new T.MeshStandardMaterial({ color: 0x7e8fc2, emissive: 0x273b78, emissiveIntensity: 0.8, metalness: 0.8 }));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.055;
  scene.add(ring);

  const character = new T.Group();
  scene.add(character);
  const body = new T.MeshStandardMaterial({ color: 0xaab8cf, roughness: 0.48, metalness: 0.28 });
  const joint = new T.MeshStandardMaterial({ color: 0x71819d, roughness: 0.4, metalness: 0.35 });
  const dark = new T.MeshStandardMaterial({ color: 0x273249, roughness: 0.58, metalness: 0.38 });
  const glow = new T.MeshStandardMaterial({ color: 0x8c7cff, emissive: 0x312c91, emissiveIntensity: 1.1, roughness: 0.28, metalness: 0.5 });
  const eyes = new T.MeshStandardMaterial({ color: 0x9fe5ff, emissive: 0x2d9cf5, emissiveIntensity: 2.2, roughness: 0.2 });
  const sphere = (at: number[], size: number[], material: any) => {
    const mesh = new T.Mesh(new T.SphereGeometry(1, 24, 18), material);
    mesh.position.set(at[0], at[1], at[2]);
    mesh.scale.set(size[0], size[1], size[2]);
    character.add(mesh);
  };
  const bone = (a: number[], b: number[], radius: number, material: any) => {
    const start = new T.Vector3(a[0], a[1], a[2]);
    const end = new T.Vector3(b[0], b[1], b[2]);
    const delta = new T.Vector3().subVectors(end, start);
    const mesh = new T.Mesh(new T.CylinderGeometry(radius * 0.82, radius, delta.length(), 14), material);
    mesh.position.copy(start).add(end).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), delta.normalize());
    character.add(mesh);
    sphere(a, [radius, radius, radius], joint);
    sphere(b, [radius * 0.92, radius * 0.92, radius * 0.92], joint);
  };

  // Neutral placeholder mannequin for camera blocking only; never treated as the artist identity.
  sphere([0, 1.27, 0], [0.34, 0.48, 0.22], body);
  sphere([0, 0.84, 0], [0.27, 0.19, 0.2], dark);
  bone([0, 1.62, 0], [0, 1.78, 0], 0.09, joint);
  sphere([0, 2.02, 0], [0.225, 0.275, 0.22], body);
  sphere([0, 1.87, 0.012], [0.16, 0.075, 0.17], dark);
  sphere([-0.082, 2.045, 0.194], [0.027, 0.034, 0.018], eyes);
  sphere([0.082, 2.045, 0.194], [0.027, 0.034, 0.018], eyes);
  sphere([0, 1.98, 0.212], [0.035, 0.035, 0.025], glow);
  sphere([0, 1.35, 0.217], [0.11, 0.11, 0.035], glow);
  sphere([0, 1.35, 0.249], [0.045, 0.045, 0.018], eyes);

  bone([-0.32, 1.55, 0], [-0.5, 1.16, 0.02], 0.105, body);
  bone([-0.5, 1.16, 0.02], [-0.46, 0.86, 0.09], 0.075, joint);
  bone([0.32, 1.55, 0], [0.5, 1.16, 0.02], 0.105, body);
  bone([0.5, 1.16, 0.02], [0.46, 0.86, 0.09], 0.075, joint);
  sphere([-0.46, 0.8, 0.1], [0.095, 0.11, 0.085], body);
  sphere([0.46, 0.8, 0.1], [0.095, 0.11, 0.085], body);

  bone([-0.15, 0.76, 0], [-0.18, 0.42, 0.02], 0.13, body);
  bone([-0.18, 0.42, 0.02], [-0.19, 0.12, 0.02], 0.09, joint);
  bone([0.15, 0.76, 0], [0.18, 0.42, 0.02], 0.13, body);
  bone([0.18, 0.42, 0.02], [0.19, 0.12, 0.02], 0.09, joint);
  const foot = new T.Mesh(new T.BoxGeometry(0.19, 0.1, 0.34), dark);
  foot.position.set(-0.19, 0.065, 0.11);
  character.add(foot);
  const otherFoot = foot.clone();
  otherFoot.position.x = 0.19;
  character.add(otherFoot);

  const axes = new T.AxesHelper(1.2);
  axes.position.set(-1.2, 0.04, -0.8);
  scene.add(axes);

  const camera = new T.PerspectiveCamera(42, 16 / 9, 0.1, 100);
  return { scene, camera };
}

function positionCamera(camera: any, shot: CameraSceneShotConfig, aspect: number) {
  const elevation = shot.elevationDeg * Math.PI / 180;
  const azimuth = shot.azimuthDeg * Math.PI / 180;
  const targetY = 1.05;
  camera.aspect = aspect;
  camera.fov = 2 * Math.atan(19.6875 / (2 * shot.focalLengthMm)) * 180 / Math.PI;
  camera.position.set(
    Math.cos(elevation) * Math.sin(azimuth) * shot.distanceM,
    targetY + Math.sin(elevation) * shot.distanceM,
    Math.cos(elevation) * Math.cos(azimuth) * shot.distanceM,
  );
  camera.lookAt(0, targetY, 0);
  camera.updateProjectionMatrix();
}

export function CameraSceneStudio({ config, onChange }: CameraSceneStudioProps) {
  const language = useUiLanguage();
  const tx = (text: string) => translateUiText(language, text);
  const initial = config?.shots?.length ? config.shots : [DEFAULT_SHOT];
  const [shots, setShots] = useState<CameraSceneShotConfig[]>(initial);
  const [activeShotId, setActiveShotId] = useState(config?.activeShotId || initial[0].id);
  const [view, setView] = useState<CameraSceneShotConfig>(initial.find(s => s.id === (config?.activeShotId || initial[0].id)) || initial[0]);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const hostRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<any>(null);
  const onChangeRef = useRef(onChange);
  const drag = useRef({ x: 0, y: 0, active: false });
  onChangeRef.current = onChange;

  const hfov = horizontalFov(view.focalLengthMm);
  const activeSetup = useMemo(() => shots.find(s => s.id === activeShotId) || shots[0], [shots, activeShotId]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let observer: ResizeObserver | null = null;
    try {
      const T = THREE as any;
      const renderer = new T.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.outputColorSpace = T.SRGBColorSpace;
      renderer.toneMapping = T.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.15;
      renderer.domElement.style.position = 'absolute';
      renderer.domElement.style.inset = '0';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.zIndex = '0';
      host.appendChild(renderer.domElement);
      const built = makeScene(T);
      const engine = { renderer, ...built, width: 0, height: 0 };
      engineRef.current = engine;
      const resize = () => {
        engine.width = Math.max(1, host.clientWidth);
        engine.height = Math.max(1, host.clientHeight);
        renderer.setSize(engine.width, engine.height, false);
        engine.camera.aspect = engine.width / engine.height;
        engine.camera.updateProjectionMatrix();
        renderer.render(engine.scene, engine.camera);
      };
      observer = new ResizeObserver(resize);
      observer.observe(host);
      resize();
      setReady(true);
    } catch (error) {
      console.error('Unable to initialize the 3D camera viewport:', error);
      setFailed(true);
    }
    return () => {
      observer?.disconnect();
      const engine = engineRef.current;
      if (engine) {
        engine.scene.traverse((object: any) => {
          object.geometry?.dispose?.();
          if (Array.isArray(object.material)) object.material.forEach((m: any) => m.dispose?.());
          else object.material?.dispose?.();
        });
        engine.renderer.dispose();
        engine.renderer.domElement.remove();
      }
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!ready || !engineRef.current || !hostRef.current) return;
    const engine = engineRef.current;
    const w = Math.max(1, engine.width || hostRef.current.clientWidth);
    const h = Math.max(1, engine.height || hostRef.current.clientHeight);
    const renderSetup = (shot: CameraSceneShotConfig, width: number, height: number) => {
      engine.renderer.setSize(width, height, false);
      positionCamera(engine.camera, shot, width / height);
      engine.renderer.render(engine.scene, engine.camera);
    };
    renderSetup(view, w, h);

    // Every saved view is rendered into a contact sheet so Gemini sees all chosen combinations.
    const timer = window.setTimeout(() => {
      try {
        const cellW = 480;
        const cellH = 270;
        const captionH = 42;
        const columns = 2;
        const rows = Math.max(1, Math.ceil(shots.length / columns));
        const sheet = document.createElement('canvas');
        sheet.width = cellW * columns;
        sheet.height = (cellH + captionH) * rows;
        const ctx = sheet.getContext('2d');
        if (!ctx) return;
        ctx.fillStyle = '#080b14';
        ctx.fillRect(0, 0, sheet.width, sheet.height);

        shots.forEach((shot, index) => {
          const x = (index % columns) * cellW;
          const y = Math.floor(index / columns) * (cellH + captionH);
          renderSetup(shot, cellW, cellH);
          ctx.drawImage(engine.renderer.domElement, x, y, cellW, cellH);
          ctx.fillStyle = '#101827';
          ctx.fillRect(x, y + cellH, cellW, captionH);
          ctx.fillStyle = '#f1f5ff';
          ctx.font = '600 13px Rubik, sans-serif';
          ctx.fillText(shot.name.slice(0, 42), x + 12, y + cellH + 16);
          ctx.fillStyle = '#a8b4ca';
          ctx.font = '11px Rubik, sans-serif';
          ctx.fillText('Az ' + shot.azimuthDeg + '° · El ' + shot.elevationDeg + '° · ' + shot.distanceM.toFixed(1) + 'm · ' + shot.focalLengthMm + 'mm', x + 12, y + cellH + 33);
        });

        const active = shots.find(s => s.id === activeShotId) || shots[0];
        renderSetup(active, w, h);
        onChangeRef.current({
          shots,
          activeShotId,
          previewImageDataUrl: sheet.toDataURL('image/jpeg', 0.76),
        });
      } catch (error) {
        console.warn('Could not capture 3D camera contact sheet:', error);
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [shots, activeShotId, view, ready]);

  const updateView = useCallback((patch: Partial<CameraSceneShotConfig>) => {
    const next = { ...view, ...patch };
    setView(next);
    setShots(current => current.map(shot => shot.id === activeShotId ? next : shot));
  }, [view, activeShotId]);

  const chooseShot = (shot: CameraSceneShotConfig) => {
    setActiveShotId(shot.id);
    setView(shot);
  };

  const presets: Array<[string, string, Partial<CameraSceneShotConfig>]> = [
    ['front', 'Front', { azimuthDeg: 0, elevationDeg: 8, distanceM: 5.5 }],
    ['three', 'Three-quarter', { azimuthDeg: 42, elevationDeg: 8, distanceM: 5.5 }],
    ['side', 'Side profile', { azimuthDeg: 90, elevationDeg: 4, distanceM: 5.2 }],
    ['low', 'Low angle', { azimuthDeg: 18, elevationDeg: -10, distanceM: 4.8 }],
    ['high', 'High angle', { azimuthDeg: 20, elevationDeg: 32, distanceM: 6.2 }],
  ];

  const addShot = () => {
    if (shots.length >= 8) return;
    const n = shots.length + 1;
    const shot = {
      id: 'camera-' + Date.now().toString(36),
      name: tx('Camera angle') + ' ' + n,
      azimuthDeg: (view.azimuthDeg + 45) % 360,
      elevationDeg: view.elevationDeg,
      distanceM: view.distanceM,
      focalLengthMm: view.focalLengthMm,
    };
    setShots(prev => [...prev, shot]);
    setActiveShotId(shot.id);
    setView(shot);
  };

  const deleteShot = () => {
    if (shots.length <= 1) return;
    const remaining = shots.filter(s => s.id !== activeShotId);
    setShots(remaining);
    setActiveShotId(remaining[0].id);
    setView(remaining[0]);
  };

  const pointerDown = (event: any) => {
    drag.current = { x: event.clientX, y: event.clientY, active: true };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  const pointerMove = (event: any) => {
    if (!drag.current.active) return;
    const dx = event.clientX - drag.current.x;
    const dy = event.clientY - drag.current.y;
    drag.current = { x: event.clientX, y: event.clientY, active: true };
    updateView({
      azimuthDeg: (view.azimuthDeg + dx * 0.45 + 360) % 360,
      elevationDeg: clamp(view.elevationDeg - dy * 0.35, -15, 65),
    });
  };
  const pointerUp = () => { drag.current.active = false; };
  const wheel = (event: any) => {
    event.preventDefault();
    updateView({ distanceM: clamp(view.distanceM + Math.sign(event.deltaY) * 0.25, 2.5, 14) });
  };

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-white/10 dark:bg-[#11131B]">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-white/10">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-500/10 text-violet-500"><Aperture className="h-5 w-5" /></div>
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">{tx('3D Camera Scene')}</h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">{tx('Position a virtual camera around a character and build a reusable multi-shot lens plan.')}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3 py-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
          <Check className="h-3.5 w-3.5" />{tx('AI camera reference is ready')}
        </div>
      </header>

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.65fr)_minmax(300px,0.9fr)]">
        <div className="min-w-0 border-b border-slate-200 p-3 dark:border-white/10 xl:border-b-0 xl:border-r">
          <div className="relative overflow-hidden rounded-xl border border-slate-700/80 bg-[#080b14]">
            <div ref={hostRef} className="camera-scene-viewport relative aspect-[16/10] w-full touch-none cursor-grab active:cursor-grabbing"
              onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerUp} onWheel={wheel}>
              {!ready && !failed && <div className="absolute inset-0 z-10 flex items-center justify-center text-xs text-slate-400">{tx('Loading 3D viewport…')}</div>}
              {failed && <div className="absolute inset-0 z-10 flex items-center justify-center p-8 text-center text-xs text-rose-300">{tx('3D preview could not start. Check WebGL support and graphics acceleration.')}</div>}
              <div className="pointer-events-none absolute inset-0 z-[1]">
                <div className="absolute inset-[8%] grid grid-cols-3 grid-rows-3 opacity-30">
                  <div className="border-r border-white/40" /><div className="border-r border-white/40" /><div />
                  <div className="col-span-3 row-start-2 border-y border-white/40" />
                </div>
                <div className="absolute left-3 top-3 rounded-md border border-white/10 bg-black/50 px-2 py-1 text-[9px] font-semibold tracking-[0.16em] text-violet-200">{tx('CAMERA VIEW')}</div>
                <div className="absolute bottom-3 right-3 rounded-md border border-white/10 bg-black/50 px-2 py-1 text-[10px] tabular-nums text-slate-200">{view.focalLengthMm}mm · {view.distanceM.toFixed(1)}m · {Math.round(hfov)}° HFOV</div>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#0d1422] px-3 py-2 text-[10px] text-slate-400">
              <span>{tx('Drag to orbit · scroll to change distance · use the controls for exact values.')}</span>
              <span className="font-mono text-violet-200">X / Y / Z · 3D</span>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {presets.map(([id, label, patch]) => (
              <button key={id} type="button" onClick={() => updateView(patch)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] font-medium text-slate-700 transition hover:border-violet-400 hover:text-violet-600 dark:border-white/10 dark:bg-white/5 dark:text-zinc-300 dark:hover:text-violet-300">
                {tx(label)}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-4 p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-zinc-100"><Camera className="h-4 w-4 text-violet-500" />{tx('Camera angle')}</div>
            <button type="button" onClick={addShot} disabled={shots.length >= 8}
              className="inline-flex items-center gap-1 rounded-lg bg-violet-600 px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-40">
              <Plus className="h-3.5 w-3.5" />{tx('Add camera angle')}
            </button>
          </div>

          <label className="block text-[11px] font-medium text-slate-600 dark:text-zinc-400">{tx('Camera setup name')}
            <input value={view.name} onChange={e => updateView({ name: e.target.value })} maxLength={42}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-violet-500 dark:border-white/10 dark:bg-black/20 dark:text-white" />
          </label>

          <div className="space-y-3">
            <label className="block">
              <div className="mb-1.5 flex items-center justify-between text-[11px] font-medium text-slate-600 dark:text-zinc-400"><span>{tx('Azimuth')}</span><strong className="font-mono text-violet-600 dark:text-violet-300">{Math.round(view.azimuthDeg)}°</strong></div>
              <input type="range" min="0" max="360" step="1" value={view.azimuthDeg} onChange={e => updateView({ azimuthDeg: Number(e.target.value) })} className="w-full accent-violet-600" />
            </label>
            <label className="block">
              <div className="mb-1.5 flex items-center justify-between text-[11px] font-medium text-slate-600 dark:text-zinc-400"><span>{tx('Elevation')}</span><strong className="font-mono text-violet-600 dark:text-violet-300">{Math.round(view.elevationDeg)}°</strong></div>
              <input type="range" min="-15" max="65" step="1" value={view.elevationDeg} onChange={e => updateView({ elevationDeg: Number(e.target.value) })} className="w-full accent-violet-600" />
            </label>
            <label className="block">
              <div className="mb-1.5 flex items-center justify-between text-[11px] font-medium text-slate-600 dark:text-zinc-400"><span>{tx('Camera distance')}</span><strong className="font-mono text-violet-600 dark:text-violet-300">{view.distanceM.toFixed(1)}m</strong></div>
              <input type="range" min="2.5" max="14" step="0.1" value={view.distanceM} onChange={e => updateView({ distanceM: Number(e.target.value) })} className="w-full accent-violet-600" />
            </label>
          </div>

          <label className="block text-[11px] font-medium text-slate-600 dark:text-zinc-400">{tx('Focal length')}
            <select value={view.focalLengthMm} onChange={e => updateView({ focalLengthMm: Number(e.target.value) })}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-violet-500 dark:border-white/10 dark:bg-black/20 dark:text-white">
              {LENSES.map(lens => <option key={lens.value} value={lens.value}>{tx(lens.label)}</option>)}
            </select>
          </label>

          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-white/10 dark:bg-black/20">
              <div className="text-[10px] text-slate-500 dark:text-zinc-500">{tx('Field of view')}</div>
              <div className="mt-1 font-mono text-base font-semibold text-violet-600 dark:text-violet-300">{Math.round(hfov)}°</div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-white/10 dark:bg-black/20">
              <div className="text-[10px] text-slate-500 dark:text-zinc-500">{tx('Saved camera setups')}</div>
              <div className="mt-1 font-mono text-base font-semibold text-slate-800 dark:text-zinc-100">{shots.length} / 8</div>
            </div>
          </div>

          <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-white/10">
            <div className="text-[11px] font-semibold text-slate-700 dark:text-zinc-300">{tx('Saved camera setups')}</div>
            <div className="max-h-40 space-y-1.5 overflow-y-auto pr-1">
              {shots.map((shot, index) => (
                <button key={shot.id} type="button" onClick={() => { setActiveShotId(shot.id); setView(shot); }}
                  className={'flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left transition ' + (shot.id === activeShotId ? 'border-violet-500/60 bg-violet-500/10' : 'border-slate-200 bg-slate-50 hover:border-violet-300 dark:border-white/10 dark:bg-black/20')}>
                  <span className="min-w-0">
                    <span className="block truncate text-[11px] font-semibold text-slate-800 dark:text-zinc-100">{index + 1}. {shot.name}</span>
                    <span className="mt-0.5 block text-[10px] text-slate-500 dark:text-zinc-500">{shot.focalLengthMm}mm · {shot.distanceM.toFixed(1)}m · {shot.azimuthDeg}° / {shot.elevationDeg}°</span>
                  </span>
                  {shot.id === activeShotId ? <Check className="h-4 w-4 shrink-0 text-violet-500" /> : <span className="h-4 w-4 shrink-0" />}
                </button>
              ))}
            </div>
            <button type="button" onClick={deleteShot} disabled={shots.length <= 1}
              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-medium text-rose-600 hover:bg-rose-500/10 disabled:cursor-not-allowed disabled:opacity-40 dark:text-rose-300">
              <Trash2 className="h-3.5 w-3.5" />{tx('Delete camera angle')}
            </button>
          </div>
        </div>
      </div>
      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3 dark:border-white/10 dark:bg-black/15">
        <div className="flex items-center gap-2 text-[11px] text-emerald-700 dark:text-emerald-300"><Check className="h-4 w-4" />{tx('AI camera reference is ready')}</div>
        <span className="text-[10px] text-slate-500 dark:text-zinc-500">{tx('All saved camera views are combined into one image and sent to Gemini with their exact settings.')}</span>
      </footer>
    </section>
  );
}
