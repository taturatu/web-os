import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

import { t } from "../lib/i18n";
import "./i18n/Model3dApp";
import { I18nText } from "../components/I18nText";

/**
 * 3D Model & Avatar Playground (3Dモデル＆アバター遊び場) — Wave 5 (2026-12-13).
 *
 * Loads a local GLB / glTF file and renders it with three.js: orbit /
 * zoom / pan via OrbitControls, auto-rotate, wireframe toggle, background
 * color, ambient + directional light intensity, playback of the model's
 * built-in animation clips, a PNG screenshot of the canvas, and basic
 * model statistics (vertices / triangles / meshes / animations).
 * Cycle-3 additions: a model-fitted floor grid toggle, a camera FOV
 * slider, animation playback speed + pause/resume, and the model's
 * bounding-box size in the info panel. Grid / FOV / speed persist in
 * localStorage alongside the other view settings.
 *
 * VRM is intentionally out of scope: @pixiv/three-vrm is not installed
 * and no dependency may be added for this app, so .vrm files are not
 * accepted (this is stated in the UI as well).
 *
 * View settings persist in localStorage under webos.model3d.*.
 * Everything runs locally — the file is read via an object URL and is
 * never uploaded anywhere.
 */

const LS = {
  bg: "webos.model3d.bg",
  autoRotate: "webos.model3d.autoRotate",
  wireframe: "webos.model3d.wireframe",
  ambient: "webos.model3d.ambient",
  directional: "webos.model3d.directional",
  grid: "webos.model3d.grid",
  fov: "webos.model3d.fov",
  animSpeed: "webos.model3d.animSpeed",
} as const;

function lsGet(key: string, fallback: string): string {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}
function lsSet(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage unavailable */
  }
}

interface ModelInfo {
  fileName: string;
  vertices: number;
  triangles: number;
  meshes: number;
  /** Bounding-box size (world units) captured at load time. */
  dims: { x: number; y: number; z: number } | null;
  animations: { name: string; duration: number }[];
}

interface ThreeRig {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  ambient: THREE.AmbientLight;
  directional: THREE.DirectionalLight;
  grid: THREE.GridHelper;
  clock: THREE.Clock;
}

const BG_PRESETS = ["#111827", "#1f2937", "#0f766e", "#7c2d12", "#e5e7eb", "#ffffff"];

export default function Model3dApp() {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const rigRef = useRef<ThreeRig | null>(null);
  const modelRef = useRef<THREE.Group | null>(null);
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const actionsRef = useRef<Map<string, THREE.AnimationAction>>(new Map());
  const homeRef = useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null);
  const objectUrlRef = useRef<string | null>(null);

  const [bg, setBg] = useState(() => lsGet(LS.bg, "#1f2937"));
  const [autoRotate, setAutoRotate] = useState(() => lsGet(LS.autoRotate, "0") === "1");
  const [wireframe, setWireframe] = useState(() => lsGet(LS.wireframe, "0") === "1");
  const [ambient, setAmbient] = useState(() => Number(lsGet(LS.ambient, "0.8")) || 0.8);
  const [directional, setDirectional] = useState(() => Number(lsGet(LS.directional, "1.6")) || 1.6);
  const [showGrid, setShowGrid] = useState(() => lsGet(LS.grid, "1") === "1");
  const [fov, setFov] = useState(() => {
    const v = Number(lsGet(LS.fov, "45"));
    return v >= 20 && v <= 90 ? v : 45;
  });
  const [animSpeed, setAnimSpeed] = useState(() => {
    const v = Number(lsGet(LS.animSpeed, "1"));
    return v >= 0.25 && v <= 2 ? v : 1;
  });
  const [info, setInfo] = useState<ModelInfo | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  // --- Scene setup (once) -------------------------------------------------
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(lsGet(LS.bg, "#1f2937"));
    const initialFov = Number(lsGet(LS.fov, "45"));
    const camera = new THREE.PerspectiveCamera(
      initialFov >= 20 && initialFov <= 90 ? initialFov : 45,
      1,
      0.01,
      10000,
    );
    camera.position.set(3, 2, 4);
    const ambientLight = new THREE.AmbientLight(0xffffff, Number(lsGet(LS.ambient, "0.8")) || 0.8);
    scene.add(ambientLight);
    const dirLight = new THREE.DirectionalLight(0xffffff, Number(lsGet(LS.directional, "1.6")) || 1.6);
    dirLight.position.set(5, 10, 7);
    scene.add(dirLight);
    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = true;
    controls.autoRotateSpeed = 2.0;
    // Floor grid: re-sized / re-positioned to fit the loaded model.
    const grid = new THREE.GridHelper(10, 10, 0x888888, 0x444444);
    grid.visible = lsGet(LS.grid, "1") === "1";
    const gridMats = Array.isArray(grid.material) ? grid.material : [grid.material];
    gridMats.forEach((m) => {
      m.transparent = true;
      m.opacity = 0.5;
    });
    scene.add(grid);

    const rig: ThreeRig = {
      renderer,
      scene,
      camera,
      controls,
      ambient: ambientLight,
      directional: dirLight,
      grid,
      clock: new THREE.Clock(),
    };
    rigRef.current = rig;

    const resize = () => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w === 0 || h === 0) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(container);

    let raf = 0;
    const loop = () => {
      raf = window.requestAnimationFrame(loop);
      const delta = rig.clock.getDelta();
      mixerRef.current?.update(delta);
      rig.controls.update();
      rig.renderer.render(rig.scene, rig.camera);
    };
    loop();

    return () => {
      window.cancelAnimationFrame(raf);
      observer.disconnect();
      controls.dispose();
      // rig.grid may have been replaced by a model-fitted grid on load.
      rig.grid.geometry.dispose();
      (Array.isArray(rig.grid.material) ? rig.grid.material : [rig.grid.material]).forEach((m) => m.dispose());
      if (modelRef.current) disposeObject(modelRef.current);
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
      renderer.dispose();
      renderer.forceContextLoss();
      rigRef.current = null;
    };
  }, []);

  // --- Setting appliers ---------------------------------------------------
  useEffect(() => {
    lsSet(LS.bg, bg);
    const rig = rigRef.current;
    if (rig) rig.scene.background = new THREE.Color(bg);
  }, [bg]);

  useEffect(() => {
    lsSet(LS.autoRotate, autoRotate ? "1" : "0");
    const rig = rigRef.current;
    if (rig) rig.controls.autoRotate = autoRotate;
  }, [autoRotate]);

  useEffect(() => {
    lsSet(LS.ambient, String(ambient));
    const rig = rigRef.current;
    if (rig) rig.ambient.intensity = ambient;
  }, [ambient]);

  useEffect(() => {
    lsSet(LS.directional, String(directional));
    const rig = rigRef.current;
    if (rig) rig.directional.intensity = directional;
  }, [directional]);

  useEffect(() => {
    lsSet(LS.wireframe, wireframe ? "1" : "0");
    applyWireframe(modelRef.current, wireframe);
  }, [wireframe]);

  useEffect(() => {
    lsSet(LS.grid, showGrid ? "1" : "0");
    const rig = rigRef.current;
    if (rig) rig.grid.visible = showGrid;
  }, [showGrid]);

  useEffect(() => {
    lsSet(LS.fov, String(fov));
    const rig = rigRef.current;
    if (rig) {
      rig.camera.fov = fov;
      rig.camera.updateProjectionMatrix();
    }
  }, [fov]);

  useEffect(() => {
    lsSet(LS.animSpeed, String(animSpeed));
    if (mixerRef.current) mixerRef.current.timeScale = animSpeed;
  }, [animSpeed]);

  function disposeObject(root: THREE.Object3D) {
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.geometry?.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        mats.forEach((m) => m?.dispose());
      }
    });
  }

  function applyWireframe(root: THREE.Object3D | null, on: boolean) {
    if (!root) return;
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        mats.forEach((m) => {
          if (m) m.wireframe = on;
        });
      }
    });
  }

  // --- Model loading --------------------------------------------------------
  const loadFile = async (file: File) => {
    const rig = rigRef.current;
    if (!rig) return;
    setLoading(true);
    setError(null);
    try {
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
      const url = URL.createObjectURL(file);
      objectUrlRef.current = url;
      const gltf = await new GLTFLoader().loadAsync(url);

      // Remove and dispose the previous model.
      if (modelRef.current) {
        rig.scene.remove(modelRef.current);
        disposeObject(modelRef.current);
        modelRef.current = null;
      }
      mixerRef.current = null;
      actionsRef.current = new Map();
      setPlaying(null);
      setPaused(false);

      const model = gltf.scene;
      rig.scene.add(model);
      modelRef.current = model;
      applyWireframe(model, wireframe);

      // Frame the model: center the controls target and place the camera
      // at a distance proportional to the bounding box size.
      const box = new THREE.Box3().setFromObject(model);
      let dims: ModelInfo["dims"] = null;
      if (!box.isEmpty()) {
        const center = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());
        dims = { x: size.x, y: size.y, z: size.z };
        const maxDim = Math.max(size.x, size.y, size.z);
        const dist = maxDim > 0 ? maxDim * 2.0 : 5;
        rig.camera.position.set(center.x + dist * 0.8, center.y + dist * 0.5, center.z + dist);
        rig.controls.target.copy(center);
        rig.controls.update();
        // Keep plain copies — camera.position / controls.target are live objects.
        homeRef.current = {
          pos: new THREE.Vector3().copy(rig.camera.position),
          target: new THREE.Vector3().copy(rig.controls.target),
        };
        // Fit the floor grid to the model: span ~2.5x the largest footprint
        // dimension and sit it on the model's base (box.min.y).
        const span = Math.max(size.x, size.z, 1) * 2.5;
        const oldGrid = rig.grid;
        const newGrid = new THREE.GridHelper(span, 10, 0x888888, 0x444444);
        const mats = Array.isArray(newGrid.material) ? newGrid.material : [newGrid.material];
        mats.forEach((m) => {
          m.transparent = true;
          m.opacity = 0.5;
        });
        newGrid.position.set(center.x, box.min.y, center.z);
        newGrid.visible = oldGrid.visible;
        rig.scene.remove(oldGrid);
        oldGrid.geometry.dispose();
        (Array.isArray(oldGrid.material) ? oldGrid.material : [oldGrid.material]).forEach((m) => m.dispose());
        rig.scene.add(newGrid);
        rig.grid = newGrid;
      }

      // Statistics.
      let vertices = 0;
      let triangles = 0;
      let meshes = 0;
      model.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh) {
          meshes += 1;
          const pos = mesh.geometry?.attributes?.position;
          const count = pos?.count ?? 0;
          vertices += count;
          triangles += Math.floor((mesh.geometry?.index ? mesh.geometry.index.count : count) / 3);
        }
      });

      if (gltf.animations.length > 0) {
        const mixer = new THREE.AnimationMixer(model);
        mixer.timeScale = animSpeed;
        mixerRef.current = mixer;
        gltf.animations.forEach((clip) => {
          actionsRef.current.set(clip.name, mixer.clipAction(clip));
        });
      }

      setInfo({
        fileName: file.name,
        vertices,
        triangles,
        meshes,
        dims,
        animations: gltf.animations.map((c) => ({ name: c.name, duration: c.duration })),
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setInfo(null);
    } finally {
      setLoading(false);
    }
  };

  const playAnimation = (name: string) => {
    actionsRef.current.forEach((action, key) => {
      if (key === name) {
        action.reset();
        action.paused = false;
        action.play();
      } else {
        action.stop();
      }
    });
    setPlaying(name);
    setPaused(false);
  };

  const togglePauseAnimation = (name: string) => {
    const action = actionsRef.current.get(name);
    if (!action) return;
    action.paused = !action.paused;
    setPaused(action.paused);
  };

  const stopAnimation = (name: string) => {
    actionsRef.current.get(name)?.stop();
    if (playing === name) {
      setPlaying(null);
      setPaused(false);
    }
  };

  const stopAllAnimations = () => {
    mixerRef.current?.stopAllAction();
    setPlaying(null);
    setPaused(false);
  };

  const resetCamera = () => {
    const rig = rigRef.current;
    const home = homeRef.current;
    if (!rig || !home) return;
    rig.camera.position.copy(home.pos);
    rig.controls.target.copy(home.target);
    rig.controls.update();
  };

  const saveScreenshot = () => {
    const rig = rigRef.current;
    if (!rig) return;
    // Render once right before capture so the PNG matches the viewport.
    rig.renderer.render(rig.scene, rig.camera);
    rig.renderer.domElement.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "model3d-screenshot.png";
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    }, "image/png");
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void loadFile(file);
  };

  const panelCls =
    "rounded-xl border border-black/10 bg-white/70 p-3 shadow-sm dark:border-white/10 dark:bg-white/5";
  const btnCls =
    "rounded-lg bg-cyan-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-cyan-700 disabled:opacity-50";
  const ghostBtnCls =
    "rounded-lg border border-cyan-600 px-3 py-1.5 text-sm font-medium text-cyan-700 hover:bg-cyan-50 dark:text-cyan-300 dark:hover:bg-white/5 disabled:opacity-50";

  return (
    <div className="flex h-full flex-col bg-slate-50 text-slate-800 dark:bg-slate-900 dark:text-slate-100">
      <header className="flex flex-wrap items-center gap-3 border-b border-black/10 px-4 py-3 dark:border-white/10">
        <h1 className="text-lg font-bold">{<I18nText jp={"3Dモデル＆アバター遊び場"} />}</h1>
        <button type="button" className={btnCls} onClick={() => fileInputRef.current?.click()} disabled={loading}>
          {loading ? t("読み込み中…") : t("モデルを開く")}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".glb,.gltf,model/gltf-binary,model/gltf+json"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void loadFile(file);
            e.target.value = "";
          }}
        />
        <span className="text-xs text-slate-500 dark:text-slate-400">
          {t("GLB / glTF ファイルを読み込んで three.js で表示します。ファイルをこの画面にドラッグ＆ドロップしても開けます。")}
        </span>
      </header>

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <div
          ref={containerRef}
          className={`relative min-h-[240px] flex-1 ${dragOver ? "outline outline-2 outline-cyan-500" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={onDrop}
        >
          <canvas ref={canvasRef} className="block h-full w-full" />
          {!info && !loading && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <span className="rounded-full bg-black/40 px-4 py-1.5 text-sm text-white">{t("モデルが読み込まれていません")}</span>
            </div>
          )}
          {error && (
            <div className="absolute inset-x-3 top-3 rounded-lg bg-red-600/90 px-3 py-2 text-sm text-white">
              {t("読み込みに失敗しました：{error}", { error })}
            </div>
          )}
        </div>

        <aside className="flex w-full shrink-0 flex-col gap-3 overflow-y-auto p-3 md:w-72">
          <section className={panelCls}>
            <h2 className="mb-2 text-sm font-semibold">{t("表示設定")}</h2>
            <label className="mb-2 flex items-center gap-2 text-sm">
              <input type="checkbox" checked={autoRotate} onChange={(e) => setAutoRotate(e.target.checked)} />
              {t("自動回転")}
            </label>
            <label className="mb-3 flex items-center gap-2 text-sm">
              <input type="checkbox" checked={wireframe} onChange={(e) => setWireframe(e.target.checked)} />
              {t("ワイヤーフレーム")}
            </label>
            <label className="mb-3 flex items-center gap-2 text-sm">
              <input type="checkbox" checked={showGrid} onChange={(e) => setShowGrid(e.target.checked)} />
              {t("床グリッド")}
            </label>
            <label className="mb-1 block text-sm">
              {t("カメラの画角（FOV）")}: {fov}°
            </label>
            <input
              type="range"
              min={20}
              max={90}
              step={1}
              value={fov}
              onChange={(e) => setFov(Number(e.target.value))}
              className="mb-3 w-full"
            />
            <label className="mb-1 block text-sm">{t("背景色")}</label>
            <div className="mb-3 flex items-center gap-2">
              <input
                type="color"
                value={bg}
                onChange={(e) => setBg(e.target.value)}
                className="h-8 w-12 cursor-pointer rounded border border-black/10 bg-transparent dark:border-white/20"
              />
              <div className="flex gap-1">
                {BG_PRESETS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={c}
                    onClick={() => setBg(c)}
                    className="h-6 w-6 rounded border border-black/20 dark:border-white/30"
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </div>
            <label className="mb-1 block text-sm">
              {t("環境光の強さ")}: {ambient.toFixed(2)}
            </label>
            <input
              type="range"
              min={0}
              max={3}
              step={0.05}
              value={ambient}
              onChange={(e) => setAmbient(Number(e.target.value))}
              className="mb-3 w-full"
            />
            <label className="mb-1 block text-sm">
              {t("平行光の強さ")}: {directional.toFixed(2)}
            </label>
            <input
              type="range"
              min={0}
              max={5}
              step={0.05}
              value={directional}
              onChange={(e) => setDirectional(Number(e.target.value))}
              className="mb-3 w-full"
            />
            <div className="flex flex-wrap gap-2">
              <button type="button" className={ghostBtnCls} onClick={resetCamera} disabled={!info}>
                {t("カメラをリセット")}
              </button>
              <button type="button" className={ghostBtnCls} onClick={saveScreenshot} disabled={!info}>
                {t("スクリーンショットを保存")}
              </button>
            </div>
          </section>

          {info && (
            <section className={panelCls}>
              <h2 className="mb-2 text-sm font-semibold">{t("モデル情報")}</h2>
              <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
                <dt className="text-slate-500 dark:text-slate-400">{t("ファイル名")}</dt>
                <dd className="min-w-0 break-all text-right font-medium">{info.fileName}</dd>
                <dt className="text-slate-500 dark:text-slate-400">{t("頂点数")}</dt>
                <dd className="text-right font-medium">{info.vertices.toLocaleString()}</dd>
                <dt className="text-slate-500 dark:text-slate-400">{t("三角形数")}</dt>
                <dd className="text-right font-medium">{info.triangles.toLocaleString()}</dd>
                <dt className="text-slate-500 dark:text-slate-400">{t("メッシュ数")}</dt>
                <dd className="text-right font-medium">{info.meshes.toLocaleString()}</dd>
                <dt className="text-slate-500 dark:text-slate-400">{t("アニメーション数")}</dt>
                <dd className="text-right font-medium">{info.animations.length.toLocaleString()}</dd>
                {info.dims && (
                  <>
                    <dt className="text-slate-500 dark:text-slate-400">{t("サイズ（幅×高さ×奥行き）")}</dt>
                    <dd className="text-right font-medium">
                      {info.dims.x.toFixed(2)} × {info.dims.y.toFixed(2)} × {info.dims.z.toFixed(2)}
                    </dd>
                  </>
                )}
              </dl>
            </section>
          )}

          {info && (
            <section className={panelCls}>
              <h2 className="mb-2 text-sm font-semibold">{t("アニメーション")}</h2>
              {info.animations.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400">{t("アニメーションはありません")}</p>
              ) : (
                <>
                  <label className="mb-1 block text-sm">
                    {t("再生速度")}: {animSpeed.toFixed(2)}x
                  </label>
                  <input
                    type="range"
                    min={0.25}
                    max={2}
                    step={0.25}
                    value={animSpeed}
                    onChange={(e) => setAnimSpeed(Number(e.target.value))}
                    className="mb-3 w-full"
                  />
                  <ul className="flex flex-col gap-2">
                    {info.animations.map((anim) => (
                      <li key={anim.name} className="flex items-center gap-2 text-sm">
                        <span className="min-w-0 flex-1 truncate" title={anim.name}>
                          {anim.name}
                          <span className="ml-2 text-xs text-slate-500 dark:text-slate-400">
                            {t("{seconds} 秒", { seconds: anim.duration.toFixed(2) })}
                          </span>
                          {playing === anim.name && (
                            <span className="ml-2 rounded-full bg-cyan-600 px-2 py-0.5 text-xs text-white">
                              {paused ? t("一時停止中") : t("再生中")}
                            </span>
                          )}
                        </span>
                        {playing === anim.name ? (
                          <>
                            <button type="button" className={ghostBtnCls} onClick={() => togglePauseAnimation(anim.name)}>
                              {paused ? t("再開") : t("一時停止")}
                            </button>
                            <button type="button" className={ghostBtnCls} onClick={() => stopAnimation(anim.name)}>
                              {t("停止")}
                            </button>
                          </>
                        ) : (
                          <button type="button" className={btnCls} onClick={() => playAnimation(anim.name)}>
                            {t("再生")}
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                  <button type="button" className={`${ghostBtnCls} mt-3`} onClick={stopAllAnimations}>
                    {t("すべて停止")}
                  </button>
                </>
              )}
            </section>
          )}

          <p className="px-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            {t("VRM 形式は対応ライブラリ（@pixiv/three-vrm）が未導入のため対象外です。")}
          </p>
        </aside>
      </div>
    </div>
  );
}
