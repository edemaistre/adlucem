/**
 * three.js engine of the 3D view. Imported only through a dynamic import() from View3D.tsx, so three.js lives in its own
 * chunk and stays out of the initial bundle. All geometry comes from sceneDescription (kernel data); the only physics here
 * is the light: a directional light placed along the kernel's Sun direction, so the shadow map falls where the kernel puts it.
 *
 * The look is a matte clay model: standard materials with roughness 1, tones mixed from the design tokens, a hemisphere light and a key
 * light, soft shadows, a plate with a real thickness and a bevel, a rounded gnomon, bricks or pavers as soft clay tiles.
 * The scene is split in two: the static group (plate, surface, lines, lettering, gnomon) is rebuilt only when the drawing, the theme or the
 * hidden layers change; the dynamic group (Sun glyph, rays, shadow tip, lights) follows the instant.
 */
import {
  BufferGeometry, CapsuleGeometry, CircleGeometry, Color, ConeGeometry, CylinderGeometry, DirectionalLight, ExtrudeGeometry, Float32BufferAttribute, Fog, Group, HemisphereLight,
  DoubleSide, InstancedMesh, Line, LineBasicMaterial, LineSegments, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PCFShadowMap, PerspectiveCamera,
  PlaneGeometry, Quaternion, Scene, Shape, SphereGeometry, SRGBColorSpace, Vector2, Vector3, WebGLRenderer, type Texture,
} from 'three';
import { enuToThree, sunRays, type LineRole, type SceneDescription, type V3 } from './scene.ts';
import { orbitFromDirection, orbitPosition, orbitRotate, orbitZoom, wheelZoomFactor, type OrbitState } from './orbit.ts';
import { backdropTexture, clayBumpTexture, falloffTexture, fontReady, patternMaps, textQuadBox, textTexture, type PatternMaps, type TextTexture } from './clay.ts';

export interface EngineOptions {
  /** Draw the kernel's shadow tip, the ray through the nodus, the Sun and the bundle of rays. Default true. */
  markers: boolean;
  onContextLost: () => void;
}

export interface Engine {
  canvas: HTMLCanvasElement;
  setScene(scene: SceneDescription): void;
  setMarkers(on: boolean): void;
  /** Layers of the drawing that are switched off in the 2D view (lines and lettering on them are not drawn). */
  setHiddenLayers(layers: readonly string[]): void;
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
 * Every clay tone is a mix of tokens (a lerp factor is the only number that is not a token).
 */
const TOKEN_OF_ROLE: Record<LineRole, string> = { cut: '--d-cut', engrave: '--d-engrave', hour: '--d-hour', half: '--d-half', decl: '--d-decl', mark: '--d-mark' };
const TOKEN_OF_TEXT_TONE: Record<string, string> = { ink: '--d-text', accent: '--d-decl', muted: '--d-mark' };

interface Palette {
  backdropTop: Color;
  backdropBottom: Color;
  /** The plate: a pale warm clay. */
  plate: Color;
  /** Units of the wall (bricks) and of the ground (pavers), and the tone they drift towards from one unit to the next. */
  brick: Color;
  paver: Color;
  brickTint: Color;
  paverTint: Color;
  role: Record<LineRole, Color>;
  text: Record<string, Color>;
  gnomon: Color;
  tip: Color;
  ray: Color;
  sun: Color;
  sky: Color;
  bounce: Color;
  direct: Color;
  fontFamily: string;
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
  const mix = (a: Color, b: Color, t: number): Color => a.clone().lerp(b, t);
  const sun = read('--sun');
  const canvas = read('--canvas');
  const paper = read('--paper');
  const sunSoft = read('--sun-soft');
  const lineStrong = read('--line-strong');
  const well = read('--well');
  // The clay tones are mixed from tokens; the dark theme has its own factors because its tokens are dark (a mix factor is not a colour).
  const dark = canvas.r + canvas.g + canvas.b < 0.3;
  const palette: Palette = {
    backdropTop: mix(canvas, read('--sky-soft'), dark ? 0.5 : 0.45),
    backdropBottom: mix(canvas, lineStrong, 0.35),
    plate: dark ? mix(mix(lineStrong, read('--ink-3'), 0.3), sunSoft, 0.25) : mix(mix(paper, sunSoft, 1), sun, 0.08).multiplyScalar(0.9),
    brick: dark ? mix(sunSoft, sun, 0.22) : mix(sunSoft, sun, 0.5).multiplyScalar(0.85),
    paver: dark ? mix(lineStrong, sunSoft, 0.35) : mix(mix(well, lineStrong, 0.5), sun, 0.06),
    brickTint: mix(sunSoft, read('--sun-ink'), 0.5),
    paverTint: mix(lineStrong, sunSoft, 0.4),
    role: Object.fromEntries((Object.entries(TOKEN_OF_ROLE) as [LineRole, string][]).map(([k, v]) => [k, read(v)])) as Record<LineRole, Color>,
    text: Object.fromEntries(Object.entries(TOKEN_OF_TEXT_TONE).map(([k, v]) => [k, read(v)])),
    gnomon: mix(read('--ink-2'), sun, 0.12),
    tip: read('--d-shadow'),
    ray: read('--sun'),
    sun,
    sky: new Color(1, 1, 1).lerp(read('--sky'), 0.1),
    bounce: new Color(1, 1, 1).lerp(sun, 0.35).multiplyScalar(0.6),
    direct: new Color(1, 1, 1).lerp(sun, 0.14),
    fontFamily: getComputedStyle(document.documentElement).getPropertyValue('--font-ui').trim() || 'system-ui, sans-serif',
  };
  probe.remove();
  return palette;
}

const v3 = (p: V3): Vector3 => {
  const q = enuToThree(p);
  return new Vector3(q[0], q[1], q[2]);
};

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

function disposeTree(root: Object3D): void {
  root.traverse((o) => {
    const m = o as Mesh;
    m.geometry?.dispose();
    const mat = m.material;
    if (Array.isArray(mat)) for (const x of mat) x.dispose();
    else mat?.dispose();
  });
}

function emptyGroup(g: Group): void {
  for (const child of [...g.children]) {
    g.remove(child);
    disposeTree(child);
  }
}

export function createEngine(host: HTMLElement, options: EngineOptions): Engine {
  const renderer = new WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'default' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap; // PCFSoftShadowMap is removed in three 0.18x and logs a warning
  const canvas = renderer.domElement;
  canvas.style.display = 'block';
  canvas.style.inlineSize = '100%';
  canvas.style.blockSize = '100%';
  canvas.style.touchAction = 'none';
  host.appendChild(canvas);

  const scene = new Scene();
  let palette = readPalette(host);
  const camera = new PerspectiveCamera(35, 1, 1, 1000);
  const staticGroup = new Group();
  const dynGroup = new Group();
  scene.add(staticGroup, dynGroup);

  // Lights live for the whole life of the engine; the dynamic update moves and tunes them.
  const hemi = new HemisphereLight(palette.sky, palette.bounce, 0.6 * Math.PI);
  const key = new DirectionalLight(palette.direct, 0);
  const fill = new DirectionalLight(palette.direct, 0);
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.radius = 3;
  scene.add(hemi, key, key.target, fill, fill.target);

  // Textures shared by successive builds, owned here and disposed here.
  const cache = {
    texts: new Map<string, TextTexture>(),
    pattern: new Map<string, PatternMaps>(),
    bump: null as Texture | null,
    backdrop: null as Texture | null,
    falloff: null as Texture | null,
  };
  function disposeText(t: TextTexture): void {
    t.texture.dispose();
    t.alpha.dispose();
  }
  function disposeCache(): void {
    for (const t of cache.texts.values()) disposeText(t);
    for (const p of cache.pattern.values()) {
      p.map.dispose();
      p.bump.dispose();
    }
    cache.bump?.dispose();
    cache.backdrop?.dispose();
    cache.texts.clear();
    cache.pattern.clear();
    cache.bump = null;
    cache.backdrop = null;
  }
  const falloff = (): Texture => (cache.falloff ??= falloffTexture(0.05));

  let orbit: OrbitState | null = null;
  let initialOrbit: OrbitState | null = null;
  let lastRadiusMm = 0;
  let markersOn = options.markers;
  let hidden = new Set<string>();
  let lastScene: SceneDescription | null = null;
  let builtKey = '';
  let studioDir = new Vector3(0.4, 0.8, 0.6).normalize();
  let glyph: Group | null = null;
  /** Disc radius of the Sun glyph in its own units, to keep its size on screen constant. */
  let glyphR = 1;
  /** Where the Sun glyph slides along the line through the nodus: from `far` (its place) down to `near`, to stay inside the frame. */
  let glyphLine: { base: Vector3; dir: Vector3; far: number; near: number } | null = null;
  let disposed = false;
  let frame = 0;
  let width = 1;
  let height = 1;

  function applyBackdrop(): void {
    cache.backdrop?.dispose();
    cache.backdrop = backdropTexture(palette.backdropTop, palette.backdropBottom);
    scene.background = cache.backdrop;
    scene.fog = new Fog(palette.backdropBottom, 1, 2);
  }
  applyBackdrop();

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
    // The Sun glyph always faces the camera.
    if (glyph) {
      glyph.quaternion.copy(camera.quaternion);
      if (glyphLine) {
        // Keep the glyph in view: slide it towards the nodus, along the Sun direction, until it projects inside the frame.
        const p = new Vector3();
        for (let k = 0; k <= 8; k++) {
          const dist = glyphLine.far + ((glyphLine.near - glyphLine.far) * k) / 8;
          p.copy(glyphLine.base).addScaledVector(glyphLine.dir, dist);
          glyph.position.copy(p);
          p.project(camera);
          if (Math.abs(p.x) <= 0.86 && Math.abs(p.y) <= 0.8) break;
        }
      }
      // Constant size on screen: the disc is about 2.2% of the view height whatever the zoom, so it never swallows the dial.
      const dist = camera.position.distanceTo(glyph.position);
      const wanted = dist * 2 * Math.tan((camera.fov * Math.PI) / 360) * 0.022;
      glyph.scale.setScalar(wanted / glyphR);
    }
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

  /** A clay material: matte, no metal. */
  const clay = (color: Color, extra: Partial<ConstructorParameters<typeof MeshStandardMaterial>[0]> = {}): MeshStandardMaterial =>
    new MeshStandardMaterial({ color, roughness: 1, metalness: 0, ...extra });

  const textKey = (text: string, tone: string): string => `${tone}\u0000${text}`;

  // ---- static part: everything that does not move with the instant

  function buildStatic(d: SceneDescription): void {
    emptyGroup(staticGroup);
    const R = Math.max(d.plate.radiusMm, 1);
    const slab = clamp(R * 0.035, 4, 12);
    const bevel = clamp(slab * 0.22, 0.8, 2.4);
    cache.bump ??= clayBumpTexture();
    const noise = cache.bump;
    noise.repeat.set(1 / 40, 1 / 40);

    // Everything on the plate lives in a group whose basis is the plane frame (drawing x, y, outward normal) in three.js axes.
    const plateGroup = new Group();
    const U = enuToThree(d.frame.U);
    const V = enuToThree(d.frame.V);
    const N = enuToThree(d.frame.n);
    plateGroup.matrixAutoUpdate = false;
    plateGroup.matrix = new Matrix4().makeBasis(new Vector3(...U), new Vector3(...V), new Vector3(...N));

    // The slab: the outline extruded backwards by its thickness, with a small bevel; the front face is the drawing plane (z = 0).
    const shape = new Shape(d.plate.outline.map((p) => new Vector2(p[0], p[1])));
    const depth = Math.max(slab - 2 * bevel, 0.5);
    const slabGeo = new ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: 1 });
    const slabMesh = new Mesh(slabGeo, clay(palette.plate, { bumpMap: noise, bumpScale: 0.8, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
    slabMesh.position.z = -(depth + bevel);
    slabMesh.castShadow = true;
    slabMesh.receiveShadow = true;
    slabMesh.userData['slabMm'] = slab;
    plateGroup.add(slabMesh);

    // The surface. Flat plate: pavement against its back. Standing plate: bricks against its back. Tilted plate: the ground stays
    // horizontal, below the plate, and the plate stands on two posts (a ground parallel to a tilted plate would be wrong).
    const free = d.surface === 'free';
    const kind = d.surface === 'wall' ? 'wall' : 'ground';
    // An equatorial style crosses the plate, so the dial is read from both faces: the marks and the lettering are repeated underneath.
    const gAxis = new Vector3(...d.gnomon.to).sub(new Vector3(...d.gnomon.from));
    const crossing = free && gAxis.length() > 1e-9 && Math.abs(gAxis.normalize().dot(new Vector3(...d.frame.n))) > 0.95;
    const zBack = -slab;
    const unit = kind === 'wall' ? palette.brick : palette.paver;
    const tint = kind === 'wall' ? palette.brickTint : palette.paverTint;
    let maps = cache.pattern.get(kind);
    if (!maps) {
      maps = patternMaps(kind, unit, tint);
      cache.pattern.set(kind, maps);
    }
    const size = Math.max(24 * R, 4800);
    maps.map.repeat.set(size / maps.tileMm[0], size / maps.tileMm[1]);
    maps.bump.repeat.copy(maps.map.repeat);
    const surfaceMat = clay(new Color(1, 1, 1), { map: maps.map, bumpMap: maps.bump, bumpScale: 2.2 });
    if (free && d.groundZMm !== null) {
      const ground = new Mesh(new PlaneGeometry(size, size), surfaceMat);
      ground.rotation.x = -Math.PI / 2;
      ground.position.y = d.groundZMm;
      ground.receiveShadow = true;
      ground.userData['surface'] = 'ground';
      staticGroup.add(ground);
      // Two posts under the two lowest corners of the plate.
      const lows = [...d.plate.vertices].sort((p, q) => p[2] - q[2]).slice(0, 2);
      const postR = clamp(slab * 0.7, 3, 14);
      for (const vtx of lows) {
        const top = vtx[2] - slab * Math.abs(d.frame.n[2]);
        const h = Math.max(top - d.groundZMm, 1);
        const post = new Mesh(new CylinderGeometry(postR, postR * 1.15, h, 14), clay(palette.plate, { bumpMap: noise, bumpScale: 0.8 }));
        post.position.set(vtx[0], d.groundZMm + h / 2, -vtx[1]);
        post.castShadow = true;
        post.receiveShadow = true;
        staticGroup.add(post);
      }
    } else {
      const surface = new Mesh(new PlaneGeometry(size, size), surfaceMat);
      surface.position.z = -slab - 0.05;
      surface.receiveShadow = true;
      surface.userData['surface'] = d.surface;
      plateGroup.add(surface);
    }

    // A soft contact shadow under the slab, for the moments when the Sun casts none.
    const blobSize = R * 3.1;
    const blob = new Mesh(
      new PlaneGeometry(blobSize, blobSize),
      new MeshBasicMaterial({ color: unit.clone().multiplyScalar(0.12), alphaMap: falloff(), transparent: true, opacity: 0.5, depthWrite: false, fog: false }),
    );
    blob.position.set((d.plate.outline.reduce((a, p) => a + p[0], 0) / d.plate.outline.length), (d.plate.outline.reduce((a, p) => a + p[1], 0) / d.plate.outline.length), -slab + 0.02);
    blob.renderOrder = 1;
    if (!free) plateGroup.add(blob);

    // Engraved lines: crisp, one colour per role, just in front of the front face.
    const byRole = new Map<LineRole, number[]>();
    for (const l of d.lines) {
      if (hidden.has(l.layer)) continue;
      const arr = byRole.get(l.role) ?? [];
      const n = l.points.length;
      const last = l.closed ? n : n - 1;
      for (let i = 0; i < last; i++) {
        const a = l.points[i]!;
        const b = l.points[(i + 1) % n]!;
        arr.push(a[0], a[1], 0.15, b[0], b[1], 0.15);
      }
      byRole.set(l.role, arr);
    }
    for (const [role, arr] of byRole) {
      const g = new BufferGeometry();
      g.setAttribute('position', new Float32BufferAttribute(arr, 3));
      const seg = new LineSegments(g, new LineBasicMaterial({ color: palette.role[role] }));
      seg.userData['role'] = role;
      plateGroup.add(seg);
      if (crossing) {
        // Same radial lines on the underside (the shadow plane cuts the plate along one line through the centre, both faces).
        const back = arr.slice();
        for (let i = 2; i < back.length; i += 3) back[i] = zBack - 0.15;
        const bg = new BufferGeometry();
        bg.setAttribute('position', new Float32BufferAttribute(back, 3));
        const bseg = new LineSegments(bg, new LineBasicMaterial({ color: palette.role[role] }));
        bseg.userData['role'] = role;
        bseg.userData['underside'] = true;
        plateGroup.add(bseg);
      }
    }

    // Lettering of the drawing: canvas-texture quads lying on the plate, right way round seen from the front.
    const unitQuad = new PlaneGeometry(1, 1);
    let texts = 0;
    for (const tx of d.texts) {
      if (hidden.has(tx.layer)) continue;
      const k = textKey(tx.text, tx.tone);
      let tt = cache.texts.get(k);
      if (!tt) {
        tt = textTexture(tx.text, palette.text[tx.tone] ?? palette.text['ink']!, palette.plate, palette.fontFamily);
        cache.texts.set(k, tt);
      }
      const box = textQuadBox(tt, tx.anchor);
      const h = tx.heightMm;
      const holder = new Group();
      holder.position.set(tx.position[0], tx.position[1], 0.3);
      holder.rotation.z = (tx.angleDeg * Math.PI) / 180;
      const quad = new Mesh(unitQuad, clay(new Color(1, 1, 1), { map: tt.texture, alphaMap: tt.alpha, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
      quad.scale.set((box.x1 - box.x0) * h, (box.y1 - box.y0) * h, 1);
      quad.position.set(((box.x0 + box.x1) / 2) * h, ((box.y0 + box.y1) / 2) * h, 0);
      quad.receiveShadow = true;
      quad.renderOrder = 2;
      quad.userData['text'] = tx.id;
      holder.add(quad);
      plateGroup.add(holder);
      texts++;
      if (crossing) {
        // Underside copy at the same place, mirrored so that it reads right way round from below (a negative scale also flips the visible side).
        const bh = new Group();
        bh.position.set(tx.position[0], tx.position[1], zBack - 0.3);
        bh.rotation.z = (tx.angleDeg * Math.PI) / 180;
        bh.scale.x = -1;
        const bq = new Mesh(unitQuad, clay(new Color(1, 1, 1), { map: tt.texture, alphaMap: tt.alpha, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
        (bq.material as MeshStandardMaterial).side = DoubleSide;
        bq.scale.copy(quad.scale);
        bq.position.copy(quad.position);
        bq.receiveShadow = true;
        bq.renderOrder = 2;
        bq.userData['text'] = tx.id;
        bq.userData['underside'] = true;
        bh.add(bq);
        plateGroup.add(bh);
      }
    }
    plateGroup.userData['texts'] = texts;
    staticGroup.add(plateGroup);

    // Gnomon: a capsule (cylinder with spherical ends) from the foot (or style base) to the free end, plus a bead at the nodus.
    const r = Math.max(d.gnomon.thicknessMm / 2, R * 0.008);
    const from = v3(d.gnomon.from);
    const to = v3(d.gnomon.to);
    // An equatorial style crosses the plate: it is a rod through the dial, so it shows on the underside too (same length, capped).
    // Only for a tilted plate (free ground); a flat or wall plate has the ground or the wall behind it.
    const front = to.clone().sub(from);
    if (free && front.length() > 1e-9 && Math.abs(front.clone().normalize().dot(new Vector3(...N))) > 0.95) {
      from.addScaledVector(front.clone().normalize(), -Math.min(front.length(), R * 1.2));
    }
    const axis = to.clone().sub(from);
    const len = axis.length();
    const gnomonMat = clay(palette.gnomon, { bumpMap: noise, bumpScale: 0.5 });
    if (len > 1e-9) {
      const cap = new Mesh(new CapsuleGeometry(r, len, 5, 16), gnomonMat);
      cap.position.copy(from).add(to).multiplyScalar(0.5);
      cap.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), axis.clone().normalize());
      cap.castShadow = true;
      cap.receiveShadow = true;
      staticGroup.add(cap);
    }
    const nodus = new Mesh(new SphereGeometry(r * 1.8, 20, 14), gnomonMat);
    nodus.position.copy(v3(d.gnomon.nodus));
    nodus.castShadow = true;
    staticGroup.add(nodus);

    // Key light shadow volume: tuned to the plate and the surface behind it.
    const ext = R * 2.4;
    key.shadow.camera.left = -ext;
    key.shadow.camera.right = ext;
    key.shadow.camera.top = ext;
    key.shadow.camera.bottom = -ext;
    key.shadow.camera.near = R * 0.5;
    key.shadow.camera.far = R * 16;
    key.shadow.camera.updateProjectionMatrix();
    key.shadow.bias = -0.0003;
    key.shadow.normalBias = Math.max(R * 0.004, 0.3);

    // Camera: keep the orbit across edits unless the plate size changed.
    // Initial viewpoint: in front of the plate (outward normal), raised, and on the side of the bottom edge of the drawing.
    const vh = Math.hypot(d.frame.V[0], d.frame.V[1]);
    const side = vh > 1e-6 ? 0.45 / vh : 0;
    const dirEnu: V3 = [0.75 * d.frame.n[0] - side * d.frame.V[0], 0.75 * d.frame.n[1] - side * d.frame.V[1], 0.75 * d.frame.n[2] + (d.surface === 'free' ? 0.7 : 0.35)];
    const radius = R * 3.8;
    if (!orbit || Math.abs(R / lastRadiusMm - 1) > 0.01) {
      const t = enuToThree(d.plate.centre);
      const dir = enuToThree(dirEnu);
      initialOrbit = orbitFromDirection(t, dir, radius);
      orbit = orbit && lastRadiusMm > 0 ? { ...initialOrbit, theta: orbit.theta, phi: orbit.phi, radius: orbit.radius * (R / lastRadiusMm) } : initialOrbit;
      orbit = { ...orbit, minRadius: initialOrbit.minRadius, maxRadius: initialOrbit.maxRadius, target: t };
    }
    lastRadiusMm = R;
    // The studio light (when the Sun gives none): from the viewer's side, raised and a little to the left.
    const dirThree = new Vector3(...enuToThree(dirEnu)).normalize();
    studioDir = dirThree.clone().add(new Vector3(-0.35, 0.55, 0)).normalize();
    camera.near = R * 0.05;
    camera.far = R * 60;
    camera.updateProjectionMatrix();
    (scene.fog as Fog).near = R * 6;
    (scene.fog as Fog).far = R * 22;
  }

  // ---- dynamic part: Sun, rays, shadow tip and lights follow the instant

  function sunGlyph(R: number, dim: boolean): Group {
    const g = new Group();
    const r = R * 0.085;
    glyphR = r;
    const o = dim ? 0.35 : 1;
    const common = { color: palette.sun, transparent: true, depthTest: false, depthWrite: false, fog: false } as const;
    const halo = new Mesh(new PlaneGeometry(r * 6, r * 6), new MeshBasicMaterial({ ...common, alphaMap: falloff(), opacity: 0.55 * o }));
    halo.renderOrder = 20;
    g.add(halo);
    // Short rays around the disc: twelve slim triangles, every other one longer.
    const pos: number[] = [];
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const r0 = r * 1.3;
      const r1 = r * (k % 2 === 0 ? 2.1 : 1.75);
      const w = r * 0.13;
      pos.push(c * r0 - s * w, s * r0 + c * w, 0, c * r0 + s * w, s * r0 - c * w, 0, c * r1, s * r1, 0);
    }
    const rayGeo = new BufferGeometry();
    rayGeo.setAttribute('position', new Float32BufferAttribute(pos, 3));
    const spikes = new Mesh(rayGeo, new MeshBasicMaterial({ ...common, opacity: o, side: DoubleSide }));
    spikes.renderOrder = 21;
    g.add(spikes);
    const disc = new Mesh(new CircleGeometry(r, 40), new MeshBasicMaterial({ ...common, opacity: o }));
    disc.renderOrder = 22;
    g.add(disc);
    return g;
  }

  function buildDynamic(d: SceneDescription): void {
    emptyGroup(dynGroup);
    glyph = null;
    glyphLine = null;
    const R = Math.max(d.plate.radiusMm, 1);
    const centre = v3(d.plate.centre);
    const sun = v3(d.sunDirection).normalize();
    const up = d.sunAltitudeDeg > 0;
    const r = Math.max(d.gnomon.thicknessMm / 2, R * 0.008);

    // Lights: the key along the kernel's Sun direction (so the shadow map falls where the kernel puts the shadow), a soft studio fill from the viewer's side.
    hemi.color.copy(palette.sky);
    hemi.groundColor.copy(palette.bounce);
    hemi.intensity = (up ? 0.42 : 0.6) * Math.PI;
    key.color.copy(palette.direct);
    fill.color.copy(palette.direct);
    key.target.position.copy(centre);
    fill.target.position.copy(centre);
    if (up) {
      key.position.copy(centre).addScaledVector(sun, R * 8);
      key.intensity = 0.72 * Math.PI;
      key.castShadow = true;
      fill.position.copy(centre).addScaledVector(studioDir, R * 8);
      fill.intensity = 0.2 * Math.PI;
    } else {
      key.position.copy(centre).addScaledVector(studioDir, R * 8);
      key.intensity = 0.7 * Math.PI;
      key.castShadow = false;
      fill.position.copy(centre).addScaledVector(studioDir.clone().multiply(new Vector3(-1, 0.3, 1)), R * 8);
      fill.intensity = 0.2 * Math.PI;
    }

    if (!markersOn) return;

    // Where the kernel puts the tip of the shadow, and the ray through the nodus.
    if (d.shadowTip) {
      const tip = new Mesh(new SphereGeometry(r * 1.5, 16, 12), new MeshBasicMaterial({ color: palette.tip, fog: false }));
      tip.position.copy(v3(d.shadowTip));
      tip.name = 'tip';
      dynGroup.add(tip);
      dynGroup.add(new Line(new BufferGeometry().setFromPoints([v3(d.gnomon.nodus), v3(d.shadowTip)]), new LineBasicMaterial({ color: palette.ray })));
    }

    // The Sun: a glyph along the Sun direction, and the bundle of parallel rays through the nodus.
    const bundle = sunRays(d, { distanceMm: 1.3 * R, columns: 5, rows: 3 });
    const sp = v3(bundle.sunPosition);
    glyph = sunGlyph(R, !up);
    glyph.position.copy(sp);
    glyph.name = 'sun';
    glyphLine = { base: v3(d.gnomon.nodus), dir: sun.clone(), far: sp.clone().sub(v3(d.gnomon.nodus)).length(), near: R * 1.1 };
    dynGroup.add(glyph);
    if (up) {
      const opacity = bundle.facing ? 0.55 : 0.22;
      const pos: number[] = [];
      for (const ray of bundle.rays) {
        const a = v3(ray.from);
        const b = v3(ray.to);
        pos.push(a.x, a.y, a.z, b.x, b.y, b.z);
      }
      const geo = new BufferGeometry();
      geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
      const lines = new LineSegments(geo, new LineBasicMaterial({ color: palette.ray, transparent: true, opacity, fog: false }));
      lines.name = 'rays';
      dynGroup.add(lines);
      // The central ray, through the nodus, is a slim rod so that it reads as the ray that casts the shadow.
      const central = bundle.rays.find((x) => x.central);
      if (central) {
        const a = v3(central.from);
        const b = v3(central.to);
        const axis = b.clone().sub(a);
        const rod = new Mesh(new CylinderGeometry(R * 0.0035, R * 0.0035, axis.length(), 8, 1), new MeshBasicMaterial({ color: palette.ray, transparent: true, opacity: bundle.facing ? 0.95 : 0.35, fog: false }));
        rod.position.copy(a).add(b).multiplyScalar(0.5);
        rod.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), axis.normalize());
        rod.name = 'central-ray';
        dynGroup.add(rod);
      }
      // Small arrowheads at the end of each ray, along the direction of travel.
      const headLen = R * 0.05;
      const heads = new InstancedMesh(
        new ConeGeometry(R * 0.0135, headLen, 10),
        new MeshBasicMaterial({ color: palette.ray, transparent: true, opacity: Math.min(1, opacity + 0.1), fog: false }),
        bundle.rays.length,
      );
      const travel = new Vector3(...enuToThree(bundle.direction)).normalize();
      const q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), travel);
      const m = new Matrix4();
      bundle.rays.forEach((ray, i) => {
        const tip = v3(ray.to).addScaledVector(travel, -headLen / 2);
        m.compose(tip, q, new Vector3(1, 1, 1));
        heads.setMatrixAt(i, m);
      });
      heads.name = 'ray-heads';
      dynGroup.add(heads);
    }
  }

  function build(d: SceneDescription): void {
    const key2 = `${d.staticKey}|${[...hidden].sort().join(',')}`;
    if (key2 !== builtKey) {
      buildStatic(d);
      builtKey = key2;
    }
    buildDynamic(d);
  }

  function invalidate(): void {
    builtKey = '';
    if (lastScene) build(lastScene);
    requestRender();
  }

  // Lettering is drawn once the page font is ready; textures made before are drawn again.
  void fontReady().then(() => {
    if (disposed) return;
    for (const t of cache.texts.values()) disposeText(t);
    cache.texts.clear();
    invalidate();
  });

  return {
    canvas,
    setScene(d) {
      lastScene = d;
      build(d);
      requestRender();
    },
    setHiddenLayers(layers) {
      const next = new Set(layers);
      if (next.size === hidden.size && [...next].every((l) => hidden.has(l))) return;
      hidden = next;
      invalidate();
    },
    refreshTheme() {
      palette = readPalette(host);
      disposeCache();
      applyBackdrop();
      invalidate();
    },
    setMarkers(on) {
      markersOn = on;
      if (lastScene) {
        buildDynamic(lastScene);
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
      emptyGroup(staticGroup);
      emptyGroup(dynGroup);
      key.shadow.map?.dispose();
      disposeCache();
      cache.falloff?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
