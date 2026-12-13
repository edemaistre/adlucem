/**
 * three.js engine of the 3D view. Imported only through a dynamic import() from View3D.tsx, so three.js lives in its own
 * chunk and stays out of the initial bundle. All geometry comes from sceneDescription (kernel data); the only physics here
 * is the light: a directional light placed along the kernel's Sun direction, so the shadow map falls where the kernel puts it.
 */
import {
  AmbientLight, BufferGeometry, Color, CylinderGeometry, DirectionalLight, Float32BufferAttribute, Group, Line, LineBasicMaterial, LineLoop,
  CanvasTexture, LineSegments, Matrix4, PlaneGeometry, RepeatWrapping, Mesh, MeshBasicMaterial, MeshLambertMaterial, type Object3D, PCFShadowMap, PerspectiveCamera, Scene,
  Shape, ShapeGeometry, SphereGeometry, SRGBColorSpace, Vector2, Vector3, WebGLRenderer, DoubleSide,
} from 'three';
import { enuToThree, type SceneDescription, type V3 } from './scene.ts';
import { orbitFromDirection, orbitPosition, orbitRotate, orbitZoom, wheelZoomFactor, type OrbitState } from './orbit.ts';

export interface EngineOptions {
  /** Draw the kernel's shadow tip, the ray through the nodus and the Sun. Default true. */
  markers: boolean;
  onContextLost: () => void;
}

export interface Engine {
  canvas: HTMLCanvasElement;
  setScene(scene: SceneDescription): void;
  setMarkers(on: boolean): void;
  /** Read the colour tokens again (after a theme change) and redraw. */
  refreshTheme(): void;
  resetView(): void;
  rotate(dxPx: number, dyPx: number): void;
  zoom(factor: number): void;
  /** CSS pixel position (relative to the canvas) of an ENU point under the current camera. */
  project(enu: V3): { x: number; y: number };
  /** Draw now (used by tests; normal drawing is scheduled on demand). */
  renderNow(): void;
  dispose(): void;
}

/**
 * Colours come from the design tokens of the page (styles/tokens.css), read from the computed style of the root element, never written here.
 * They are read again when the theme changes (Engine.refreshTheme), so the view follows light, dark and system live.
 */
const TOKEN_OF_TONE: Record<string, string> = { ink: '--d-hour', accent: '--d-decl', muted: '--d-mark' };

interface Palette {
  background: Color;
  plate: Color;
  /** Wall and ground patterns: the unit and the joint between units, as CSS colours resolved from tokens. */
  brick: string;
  paver: string;
  joint: string;
  outline: Color;
  tone: Record<string, Color>;
  gnomon: Color;
  tip: Color;
  ray: Color;
  sun: Color;
  /** Light colours: neutral ambient, and a direct light warmed a little towards the sun token. */
  ambient: Color;
  direct: Color;
}

/** Resolve a token to a THREE.Color through a probe element, so aliases (var(--x)) and any CSS colour syntax work. */
function readPalette(host: HTMLElement): Palette {
  const probe = document.createElement('span');
  probe.style.display = 'none';
  host.appendChild(probe);
  const read = (token: string): Color => {
    probe.style.color = '';
    probe.style.color = `var(${token})`;
    const m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/.exec(getComputedStyle(probe).color);
    // sRGB in, working colour space out (as new Color('#rrggbb') does).
    return m ? new Color().setRGB(Number(m[1]) / 255, Number(m[2]) / 255, Number(m[3]) / 255, SRGBColorSpace) : new Color(0.5, 0.5, 0.5);
  };
  const cssOf = (token: string): string => {
    probe.style.color = '';
    probe.style.color = `var(${token})`;
    return getComputedStyle(probe).color;
  };
  const sun = read('--sun');
  const palette: Palette = {
    background: read('--canvas'),
    plate: read('--paper'),
    brick: cssOf('--sun-soft'),
    paver: cssOf('--well'),
    joint: cssOf('--line-strong'),
    outline: read('--d-cut'),
    tone: Object.fromEntries(Object.entries(TOKEN_OF_TONE).map(([k, v]) => [k, read(v)])),
    gnomon: read('--ink-2'),
    tip: read('--d-shadow'),
    ray: read('--sun'),
    sun,
    ambient: new Color(1, 1, 1),
    direct: new Color(1, 1, 1).lerp(sun, 0.12),
  };
  probe.remove();
  return palette;
}

/** Repeating pattern drawn on a canvas (no image file: the application is offline). Real sizes: brick 215 x 65 mm with 10 mm joints, paver 300 x 300 mm with 6 mm joints. */
function patternTexture(kind: 'wall' | 'ground', palette: Palette): { texture: CanvasTexture; tileMm: [number, number] } {
  const canvas = document.createElement('canvas');
  const px = 0.6; // canvas pixels per mm
  const tileMm: [number, number] = kind === 'wall' ? [860, 260] : [600, 600];
  canvas.width = Math.round(tileMm[0] * px);
  canvas.height = Math.round(tileMm[1] * px);
  const g = canvas.getContext('2d');
  if (g) {
    g.fillStyle = palette.joint;
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.fillStyle = kind === 'wall' ? palette.brick : palette.paver;
    if (kind === 'wall') {
      const bw = 215 * px, bh = 65 * px, j = 10 * px;
      for (let row = 0; row < 4; row++) {
        const off = row % 2 === 0 ? 0 : bw / 2;
        for (let i = -1; i < 5; i++) g.fillRect(i * bw + off + j / 2, row * bh + j / 2, bw - j, bh - j);
      }
    } else {
      const s = 300 * px, j = 6 * px;
      for (let r = 0; r < 2; r++) for (let c = 0; c < 2; c++) g.fillRect(c * s + j / 2, r * s + j / 2, s - j, s - j);
    }
  }
  const texture = new CanvasTexture(canvas);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return { texture, tileMm };
}

const v3 = (p: V3): Vector3 => {
  const q = enuToThree(p);
  return new Vector3(q[0], q[1], q[2]);
};

function disposeTree(root: Object3D): void {
  root.traverse((o) => {
    const m = o as Mesh;
    m.geometry?.dispose();
    const mat = m.material;
    if (Array.isArray(mat)) for (const x of mat) x.dispose();
    else mat?.dispose();
  });
}

export function createEngine(host: HTMLElement, options: EngineOptions): Engine {
  const renderer = new WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'default' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const canvas = renderer.domElement;
  canvas.style.display = 'block';
  canvas.style.inlineSize = '100%';
  canvas.style.blockSize = '100%';
  canvas.style.touchAction = 'none';
  host.appendChild(canvas);

  const scene = new Scene();
  let palette = readPalette(host);
  scene.background = palette.background.clone();
  const camera = new PerspectiveCamera(35, 1, 1, 1000);
  const content = new Group();
  scene.add(content);

  let orbit: OrbitState | null = null;
  let initialOrbit: OrbitState | null = null;
  let lastRadiusMm = 0;
  let markersOn = options.markers;
  let lastScene: SceneDescription | null = null;
  let disposed = false;
  let frame = 0;
  let width = 1;
  let height = 1;

  function applyCamera(): void {
    if (!orbit) return;
    const p = orbitPosition(orbit);
    camera.position.set(p[0], p[1], p[2]);
    camera.lookAt(orbit.target[0], orbit.target[1], orbit.target[2]);
    camera.updateMatrixWorld();
  }

  function renderNow(): void {
    if (disposed) return;
    applyCamera();
    renderer.render(scene, camera);
  }

  function requestRender(): void {
    if (disposed || frame !== 0) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      renderNow();
    });
  }

  function resize(): void {
    const w = Math.max(1, Math.floor(host.clientWidth));
    const h = Math.max(1, Math.floor(host.clientHeight));
    width = w;
    height = h;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    requestRender();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();

  // Pointer interaction: drag rotates, wheel and pinch zoom.
  const pointers = new Map<number, { x: number; y: number }>();
  let pinchDist = 0;
  const onDown = (e: PointerEvent): void => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()] as [{ x: number; y: number }, { x: number; y: number }];
      pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
    }
  };
  const onMove = (e: PointerEvent): void => {
    const prev = pointers.get(e.pointerId);
    if (!prev || !orbit) return;
    const cur = { x: e.clientX, y: e.clientY };
    if (pointers.size === 1) {
      orbit = orbitRotate(orbit, cur.x - prev.x, cur.y - prev.y);
    } else if (pointers.size === 2) {
      pointers.set(e.pointerId, cur);
      const [a, b] = [...pointers.values()] as [{ x: number; y: number }, { x: number; y: number }];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinchDist > 0 && d > 0) orbit = orbitZoom(orbit, pinchDist / d);
      pinchDist = d;
    }
    pointers.set(e.pointerId, cur);
    requestRender();
  };
  const onUp = (e: PointerEvent): void => {
    pointers.delete(e.pointerId);
    pinchDist = 0;
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
  };
  const onWheel = (e: WheelEvent): void => {
    if (!orbit) return;
    e.preventDefault();
    const dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
    orbit = orbitZoom(orbit, wheelZoomFactor(dy));
    requestRender();
  };
  const onLost = (e: Event): void => {
    e.preventDefault();
    options.onContextLost();
  };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('webglcontextlost', onLost);

  function build(d: SceneDescription): void {
    for (const child of [...content.children]) {
      content.remove(child);
      disposeTree(child);
    }
    const R = Math.max(d.plate.radiusMm, 1);
    const centre = v3(d.plate.centre);

    // Plate, in a group whose basis is the plane frame (drawing x, y, normal) expressed in three.js axes.
    const plateGroup = new Group();
    const U = enuToThree(d.frame.U);
    const V = enuToThree(d.frame.V);
    const N = enuToThree(d.frame.n);
    plateGroup.matrixAutoUpdate = false;
    plateGroup.matrix = new Matrix4().makeBasis(new Vector3(...U), new Vector3(...V), new Vector3(...N));
    const shape = new Shape(d.plate.outline.map((p) => new Vector2(p[0], p[1])));
    const plate = new Mesh(
      new ShapeGeometry(shape),
      new MeshLambertMaterial({ color: palette.plate, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 }),
    );
    plate.receiveShadow = true;
    plateGroup.add(plate);
    // The surface the plate is fixed on, a little behind it: bricks on a wall, pavement on the ground.
    const { texture, tileMm } = patternTexture(d.surface, palette);
    const size = Math.max(6 * R, 1200);
    texture.repeat.set(size / tileMm[0], size / tileMm[1]);
    const surface = new Mesh(
      new PlaneGeometry(size, size),
      new MeshLambertMaterial({ map: texture, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: 4, polygonOffsetUnits: 4 }),
    );
    surface.position.set(0, 0, -0.5);
    surface.receiveShadow = true;
    surface.userData['surface'] = d.surface;
    plateGroup.add(surface);
    const border = new LineLoop(
      new BufferGeometry().setFromPoints(d.plate.outline.map((p) => new Vector3(p[0], p[1], 0))),
      new LineBasicMaterial({ color: palette.outline }),
    );
    plateGroup.add(border);

    const byTone = new Map<string, number[]>();
    for (const l of d.lines) {
      const arr = byTone.get(l.tone) ?? [];
      const n = l.points.length;
      const last = l.closed ? n : n - 1;
      for (let i = 0; i < last; i++) {
        const a = l.points[i]!;
        const b = l.points[(i + 1) % n]!;
        arr.push(a[0], a[1], 0, b[0], b[1], 0);
      }
      byTone.set(l.tone, arr);
    }
    for (const [tone, arr] of byTone) {
      const g = new BufferGeometry();
      g.setAttribute('position', new Float32BufferAttribute(arr, 3));
      plateGroup.add(new LineSegments(g, new LineBasicMaterial({ color: palette.tone[tone] ?? palette.tone['ink']! })));
    }
    content.add(plateGroup);

    // Gnomon: a thin cylinder from the foot (or style base) to the free end, plus a sphere at the nodus.
    const r = Math.max(d.gnomon.thicknessMm / 2, R * 0.008);
    const from = v3(d.gnomon.from);
    const to = v3(d.gnomon.to);
    const axis = to.clone().sub(from);
    const len = axis.length();
    if (len > 1e-9) {
      const cyl = new Mesh(new CylinderGeometry(r, r, len, 12, 1), new MeshLambertMaterial({ color: palette.gnomon }));
      cyl.position.copy(from).add(to).multiplyScalar(0.5);
      cyl.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), axis.clone().normalize());
      cyl.castShadow = true;
      content.add(cyl);
    }
    const nodus = new Mesh(new SphereGeometry(r * 1.8, 16, 12), new MeshLambertMaterial({ color: palette.gnomon }));
    nodus.position.copy(v3(d.gnomon.nodus));
    nodus.castShadow = true;
    content.add(nodus);

    // Light along the kernel's Sun direction.
    const sun = v3(d.sunDirection).normalize();
    const up = d.sunAltitudeDeg > 0;
    const ambient = new AmbientLight(palette.ambient, 0.45 * Math.PI);
    content.add(ambient);
    const light = new DirectionalLight(palette.direct, up ? 0.8 * Math.PI : 0);
    light.position.copy(centre).addScaledVector(sun, R * 8);
    light.target.position.copy(centre);
    light.castShadow = up;
    const ext = R * 2.2;
    light.shadow.camera.left = -ext;
    light.shadow.camera.right = ext;
    light.shadow.camera.top = ext;
    light.shadow.camera.bottom = -ext;
    light.shadow.camera.near = R * 0.5;
    light.shadow.camera.far = R * 16;
    light.shadow.camera.updateProjectionMatrix();
    light.shadow.mapSize.set(2048, 2048);
    light.shadow.bias = -0.0004;
    light.shadow.normalBias = R * 0.0006;
    content.add(light);
    content.add(light.target);

    // Markers: where the kernel puts the tip of the shadow, the ray through the nodus, and the Sun.
    if (markersOn) {
      if (d.shadowTip) {
        const tip = new Mesh(new SphereGeometry(r * 1.6, 16, 12), new MeshBasicMaterial({ color: palette.tip }));
        tip.position.copy(v3(d.shadowTip));
        content.add(tip);
        content.add(new Line(new BufferGeometry().setFromPoints([v3(d.gnomon.nodus), v3(d.shadowTip)]), new LineBasicMaterial({ color: palette.ray })));
      }
      if (up) {
        const s = new Mesh(new SphereGeometry(R * 0.05, 16, 12), new MeshBasicMaterial({ color: palette.sun }));
        s.position.copy(centre).addScaledVector(sun, R * 3);
        content.add(s);
      }
    }

    // Camera: keep the orbit across edits unless the plate size changed.
    // Initial viewpoint: in front of the plate (outward normal), raised, and on the side of the bottom edge of the drawing.
    const vh = Math.hypot(d.frame.V[0], d.frame.V[1]);
    const side = vh > 1e-6 ? 0.45 / vh : 0;
    const dirEnu: V3 = [0.75 * d.frame.n[0] - side * d.frame.V[0], 0.75 * d.frame.n[1] - side * d.frame.V[1], 0.75 * d.frame.n[2] + 0.35];
    const radius = R * 3;
    if (!orbit || Math.abs(R / lastRadiusMm - 1) > 0.01) {
      const t = enuToThree(d.plate.centre);
      const dir = enuToThree(dirEnu);
      initialOrbit = orbitFromDirection(t, dir, radius);
      orbit = orbit && lastRadiusMm > 0 ? { ...initialOrbit, theta: orbit.theta, phi: orbit.phi, radius: orbit.radius * (R / lastRadiusMm) } : initialOrbit;
      orbit = { ...orbit, minRadius: initialOrbit.minRadius, maxRadius: initialOrbit.maxRadius, target: t };
    }
    lastRadiusMm = R;
    camera.near = R * 0.05;
    camera.far = R * 60;
    camera.updateProjectionMatrix();
  }

  return {
    canvas,
    setScene(d) {
      lastScene = d;
      build(d);
      requestRender();
    },
    refreshTheme() {
      palette = readPalette(host);
      scene.background = palette.background.clone();
      if (lastScene) build(lastScene);
      requestRender();
    },
    setMarkers(on) {
      markersOn = on;
      if (lastScene) {
        build(lastScene);
        requestRender();
      }
    },
    resetView() {
      if (initialOrbit) orbit = { ...initialOrbit };
      requestRender();
    },
    rotate(dx, dy) {
      if (orbit) orbit = orbitRotate(orbit, dx, dy);
      requestRender();
    },
    zoom(factor) {
      if (orbit) orbit = orbitZoom(orbit, factor);
      requestRender();
    },
    project(enu) {
      applyCamera();
      const p = v3(enu).project(camera);
      return { x: (p.x * 0.5 + 0.5) * width, y: (-p.y * 0.5 + 0.5) * height };
    },
    renderNow,
    dispose() {
      if (disposed) return;
      disposed = true;
      if (frame !== 0) cancelAnimationFrame(frame);
      ro.disconnect();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('webglcontextlost', onLost);
      for (const child of [...content.children]) {
        content.remove(child);
        disposeTree(child);
      }
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
