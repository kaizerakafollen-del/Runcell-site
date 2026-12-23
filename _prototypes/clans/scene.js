/* =========================================================================
   scene.js — 3D-макет района. Рисует кадр по прогрессу и ничего не помнит
   между кадрами: draw(p) можно вызывать в любом порядке.
   ========================================================================= */
import * as T from './three.min.js';
import { cells, contested, routes, state, span, ease, AVENUES, PARK, STREET, R, A, reach } from './story.js';

export const COLORS = { a: '#00C7BE', b: '#FF6B35', you: '#CCFF40', lena: '#5AC8FA', max: '#AF7BFF', route: '#1E90FF' };
const THEME = {
  dark: { block: '#1B232E', street: '#3A4656', park: '#245B3C', path: '#3F6E50', water: '#23506B', side: '#111822', building: '#56657A', tree: '#2C6A46', sky: '#A9C4E8', ground: '#0B1018', sun: '#FFE9CF', sunK: 2.1, skyK: 1.25, fill: 0.3, ink: '#F4F7FA' },
  light: { block: '#DDE3E4', street: '#FFFFFF', park: '#A9D3A0', path: '#E6F1DC', water: '#9FCFE6', side: '#B9C4C8', building: '#F7F5F0', tree: '#6FAE6E', sky: '#EAF4FF', ground: '#B9C2C4', sun: '#FFF4E2', sunK: 2.2, skyK: 1.7, fill: 0.42, ink: '#0B1118' },
};
const inside = (px, pz) => cells.find(c => { // правильный шестиугольник вершиной к парку
  const dx = Math.abs(px - c.x), dz = Math.abs(pz - c.z);
  return dx <= R * 0.866 && dz <= R - dx / Math.sqrt(3);
});
const inPark = (px, pz) => px > PARK.x0 && px < PARK.x1 && pz > 0;

export function createScene(canvas, { small }) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;       // город неподвижен: тень считается один раз
  const scene = new T.Scene();
  const trash = [];
  const own = thing => { trash.push(thing); return thing; };
  const sky = new T.HemisphereLight(), sun = new T.DirectionalLight();
  sun.position.set(14, 22, 12);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -19, right: 19, top: 17, bottom: -17, near: 1, far: 60 });
  sun.shadow.mapSize.setScalar(small ? 1024 : 2048);
  sun.shadow.normalBias = 0.04;
  scene.add(sky, sun);

  /* ---- Плита из 46 сот с картой улиц ---------------------------------------- */
  const W = 36, H = 27, PX = small ? 48 : 72;
  const map = document.createElement('canvas');
  map.width = W * PX; map.height = H * PX;
  const ink = map.getContext('2d');
  const mapTexture = own(new T.CanvasTexture(map));
  mapTexture.colorSpace = T.SRGBColorSpace;
  mapTexture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const hex = (r, inner) => {
    const shape = new T.Shape();
    const corner = (n, q) => [Math.sin(n * Math.PI / 3) * q, Math.cos(n * Math.PI / 3) * q];
    for (let n = 0; n < 6; n++) shape[n ? 'lineTo' : 'moveTo'](...corner(n, r));
    shape.closePath();
    if (inner) { const hole = new T.Path(); for (let n = 0; n < 6; n++) hole[n ? 'lineTo' : 'moveTo'](...corner(n, inner)); hole.closePath(); shape.holes.push(hole); }
    return own(new T.ShapeGeometry(shape).rotateX(-Math.PI / 2));
  };
  const plate = own(new T.CylinderGeometry(R * 0.985, R * 0.985, 0.7, 6, 1, true));
  const sideMaterial = own(new T.MeshLambertMaterial());
  const sides = new T.InstancedMesh(plate, sideMaterial, cells.length);
  const m4 = new T.Matrix4();
  cells.forEach((c, n) => sides.setMatrixAt(n, m4.makeTranslation(c.x, -0.35, c.z)));
  const topShape = hex(R * 0.985);
  const topMaterial = own(new T.MeshLambertMaterial({ map: mapTexture }));
  const base = new T.Group();
  scene.add(base);
  base.add(sides);
  const planarUV = (geometry, c) => {
    const p = geometry.attributes.position, uv = geometry.attributes.uv;
    for (let n = 0; n < p.count; n++) uv.setXY(n, (p.getX(n) + c.x + W / 2) / W, 1 - (p.getZ(n) + c.z + H / 2) / H);
    return geometry;
  };
  for (const c of cells) {
    const top = new T.Mesh(own(planarUV(topShape.clone(), c)), topMaterial);
    top.position.set(c.x, 0, c.z);
    top.receiveShadow = true;
    base.add(top);
  }

  function paintMap(t) {
    const px = v => (v + W / 2) * PX, pz = v => (v + H / 2) * PX;
    const line = (pts, w, color) => { ink.strokeStyle = color; ink.lineWidth = w * PX; ink.beginPath(); pts.forEach((p, n) => ink[n ? 'lineTo' : 'moveTo'](px(p[0]), pz(p[1]))); ink.stroke(); };
    ink.lineJoin = ink.lineCap = 'round';
    ink.fillStyle = t.block; ink.fillRect(0, 0, map.width, map.height);
    for (let n = -14; n <= 14; n++) line([[-18, n * STREET], [18, n * STREET]], n === 0 || n === -2 || n === 13 ? 0.24 : 0.12, t.street);
    AVENUES.forEach(a => line([[a, -14], [a, 14]], 0.24, t.street));
    line([[1.57, -11.3], [PARK.x1, 0], [6.46, 5.8], [6.9, 14]], 0.24, t.street);            // Бродвей
    ink.fillStyle = t.park; ink.fillRect(px(PARK.x0) + 0.12 * PX, pz(0) + 0.12 * PX, (PARK.x1 - PARK.x0 - 0.24) * PX, 14 * PX);
    const curve = (pts, w) => { ink.strokeStyle = t.path; ink.lineWidth = w * PX; ink.beginPath(); ink.moveTo(px(pts[0][0]), pz(pts[0][1])); for (let n = 1; n < pts.length - 1; n++) ink.quadraticCurveTo(px(pts[n][0]), pz(pts[n][1]), px((pts[n][0] + pts[n + 1][0]) / 2), pz((pts[n][1] + pts[n + 1][1]) / 2)); ink.stroke(); };
    curve([[-4, 0.6], [-2.9, 1.15], [-1.5, 0.9], [0, 0.7], [1.5, 1], [2.9, 1.2], [3.2, 3], [2.8, 6], [3.2, 9], [3, 14]], 0.16);
    curve([[-2.9, 1.1], [-3.2, 3], [-2.6, 5.5], [-3.1, 8], [-2.9, 14]], 0.16);
    curve([[-3, 3.3], [-1, 2.8], [1, 3.4], [3, 3]], 0.09); curve([[-2.8, 6.4], [-0.5, 6], [1, 4.4], [0, 2.8], [0.2, 0.8]], 0.09);
    ink.fillStyle = t.water;
    const lake = (cx, cz, a, b, turn) => { ink.beginPath(); ink.ellipse(px(cx), pz(cz), a * PX, b * PX, turn, 0, 7); ink.fill(); };
    lake(-2.9, 0.62, 0.62, 0.2, 0.25); lake(-3.3, 0.8, 0.3, 0.16, -0.5);                        // пруд у 59-й
    lake(0.6, 8.2, 1.7, 0.5, 0.35); lake(1.7, 9.1, 0.6, 0.7, 0);                                 // озеро
    ink.fillStyle = t.block; ink.beginPath(); ink.arc(px(PARK.x1), pz(0), 0.42 * PX, 0, 7); ink.fill();
    ink.strokeStyle = t.street; ink.lineWidth = 0.2 * PX; ink.stroke();                          // Коламбус-сёркл
    mapTexture.needsUpdate = true;
  }

  /* ---- Дома и деревья ---------------------------------------------------------- */
  let seed = 59;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const boxes = [];
  const towers = [ // x, z, ширина, глубина, высота: узнаваемые дома, высота × 0,7
    [1.95, -1.25, 0.36, 0.3, 3.3], [0.35, -1.25, 0.22, 0.42, 3.05], [1.05, -1.25, 0.34, 0.34, 2.15], [-6, -2.05, 0.3, 0.3, 3],
    [4.75, -0.38, 0.34, 0.26, 1.6], [4.75, -0.72, 0.34, 0.26, 1.6], [-4.75, -0.42, 0.55, 0.4, 1.5], [-3.65, -1.2, 0.4, 0.5, 1.45],
    [-5.05, -2.05, 0.36, 0.4, 1.42], [-8.4, -4.45, 0.5, 0.5, 1.95], [-2.9, -7.65, 0.7, 0.34, 1.85], [-6.0, -10.9, 0.9, 0.5, 1.75],
    [2.6, -1.2, 0.3, 0.3, 1.5], [0.4, -2.05, 0.3, 0.3, 1.6], [-0.5, -3.7, 0.34, 0.4, 1.35], [2.9, -7.6, 0.5, 0.45, 1.6], [2.4, -4.4, 0.45, 0.4, 1.5],
  ];
  const add = (bx, bz, w, d, h) => { const cell = inside(bx, bz); if (cell && inside(bx - w / 2, bz) && inside(bx + w / 2, bz) && inside(bx, bz - d / 2) && inside(bx, bz + d / 2)) boxes.push({ bx, bz, w, d, h, cell }); };
  for (const [bx, bz, w, d, h] of towers) { add(bx, bz, w, d, h * 0.72); add(bx, bz, w * 0.78, d * 0.78, h * 0.92); add(bx, bz, w * 0.5, d * 0.5, h); }
  for (let a = 0; a < AVENUES.length - 1; a++) for (let s = -14; s < 14; s++) {
    const x0 = AVENUES[a] + 0.17, x1 = AVENUES[a + 1] - 0.17, z0 = s * STREET + 0.13, z1 = (s + 1) * STREET - 0.13;
    if (inPark((x0 + x1) / 2, (z0 + z1) / 2)) continue;
    for (let left = x0; left < x1 - 0.12;) {
      const w = Math.min(x1 - left, 0.24 + random() * 0.4), edge = left === x0 || left + w >= x1 - 0.05;
      const midtown = s < 0 && s > -12 && left > -9 && left < 5;
      for (const half of random() < 0.22 ? [0] : [-1, 1]) {
        const d = half ? (z1 - z0) / 2 - 0.02 : z1 - z0, bx = left + w / 2, bz = (z0 + z1) / 2 + half * (z1 - z0) / 4;
        const h = midtown ? 0.28 + random() ** 2.2 * 1.15 : (edge ? 0.32 : 0.15) + random() ** 2 * 0.4;
        if (towers.some(t => Math.abs(t[0] - bx) < (t[2] + w) / 2 && Math.abs(t[1] - bz) < (t[3] + d) / 2)) continue;
        // Бродвей идёт наискосок: дома на нём не ставим.
        const broadway = bz < 0 ? PARK.x1 + bz * 0.217 : bz < 5.8 ? PARK.x1 + bz * 0.42 : 6.5;
        if (Math.abs(bx - broadway) < w / 2 + 0.12 || Math.hypot(bx - PARK.x1, bz) < 0.62) continue;
        add(bx, bz, w - 0.03, d, h);
      }
      left += w;
    }
  }
  const shade = material => { // дом темнее у земли, без текстур
    material.onBeforeCompile = s => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vUp;').replace('#include <project_vertex>', '#include <project_vertex>\nvUp = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).y;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vUp;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(.62, 1.08, smoothstep(0., 1.3, vUp));');
    };
    return own(material);
  };
  const box = own(new T.BoxGeometry(1, 1, 1).translate(0, 0.5, 0));
  const city = new T.InstancedMesh(box, shade(new T.MeshLambertMaterial()), boxes.length);
  city.castShadow = city.receiveShadow = true;
  boxes.forEach((b, n) => city.setMatrixAt(n, m4.makeScale(b.w, b.h, b.d).setPosition(b.bx, 0, b.bz)));
  base.add(city);

  const spots = [];
  while (spots.length < (small ? 260 : 520)) {
    const tx = PARK.x0 + 0.2 + random() * (PARK.x1 - PARK.x0 - 0.4), tz = 0.3 + random() * 10.4;
    const free = Math.hypot((tx + 2.9) / 1.1, (tz - 0.7) / 0.5) > 1 && Math.hypot((tx - 0.8) / 2, (tz - 8.4) / 1) > 1 && Math.abs(tz - 0.95) > 0.2 && Math.hypot(tx + 0.3, (tz - 4.6) / 0.8) > 0.9;
    if (free && inside(tx, tz)) spots.push([tx, tz, 0.09 + random() * 0.09]);
  }
  const trees = new T.InstancedMesh(own(new T.IcosahedronGeometry(1, 0)), shade(new T.MeshLambertMaterial({ flatShading: true })), spots.length);
  trees.castShadow = true;
  spots.forEach(([tx, tz, r], n) => trees.setMatrixAt(n, m4.makeScale(r, r * 1.2, r).setPosition(tx, r, tz)));
  base.add(trees);

  /* ---- Цвет сот, границы и эмблемы ------------------------------------------------ */
  // Клан виден по цвету, рисунку заливки и границы, и по эмблеме.
  const fillShader = {
    vertexShader: `varying vec2 vP;varying vec2 vW;
      #include <clipping_planes_pars_vertex>
      void main(){vP=position.xz;vec4 w=modelMatrix*vec4(position,1.);vW=w.xz;vec4 mvPosition=viewMatrix*w;
      #include <clipping_planes_vertex>
      gl_Position=projectionMatrix*mvPosition;}`,
    fragmentShader: `varying vec2 vP;varying vec2 vW;uniform vec3 cA,cB;uniform float take,alpha;
      #include <clipping_planes_pars_fragment>
      void main(){
      #include <clipping_planes_fragment>
      float front=mix(-1.9,1.9,take);float mine=smoothstep(front+.03,front-.03,vP.x);
      float hatch=smoothstep(.36,.44,abs(fract((vW.x+vW.y)*1.6)-.5));
      vec3 c=mix(cB,cA,mine);float a=alpha*mix(.62+.38*hatch,1.,mine);
      float wave=take>0.&&take<1.?smoothstep(.22,0.,abs(vP.x-front)):0.;
      c=mix(c,vec3(1.),wave*.8);a=max(a,wave);
      gl_FragColor=vec4(c,a);
      #include <colorspace_fragment>
      }`,
  };
  const fillShape = hex(R * 0.97), ring = hex(R * 0.965, R * 0.9);
  const dashes = (() => {
    const g = new T.BufferGeometry(), v = [];
    for (let n = 0; n < 6; n++) for (let k = 0; k < 5; k++) {
      const at = (t, q) => { const a = n * Math.PI / 3, b = a + Math.PI / 3; return [(Math.sin(a) * (1 - t) + Math.sin(b) * t) * q, 0, (Math.cos(a) * (1 - t) + Math.cos(b) * t) * q]; };
      const t0 = (k + 0.2) / 5, t1 = (k + 0.8) / 5, o = R * 0.965, i = R * 0.9;
      v.push(...at(t0, i), ...at(t0, o), ...at(t1, o), ...at(t0, i), ...at(t1, o), ...at(t1, i));
    }
    g.setAttribute('position', new T.Float32BufferAttribute(v, 3));
    return own(g);
  })();
  const emblem = kind => { // оригинальные знаки: гора и искра
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.beginPath();
    (kind === 'a' ? [[8, 104], [48, 30], [66, 62], [80, 42], [120, 104]] : [[64, 6], [77, 51], [122, 64], [77, 77], [64, 122], [51, 77], [6, 64], [51, 51]]).forEach((p, n) => g[n ? 'lineTo' : 'moveTo'](...p));
    g.closePath(); g.fill();
    return own(new T.CanvasTexture(c));
  };
  const marks = { a: emblem('a'), b: emblem('b') };
  const flat = own(new T.PlaneGeometry(1.5, 1.5).rotateX(-Math.PI / 2));
  const overlay = options => own(new T.MeshBasicMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, ...options }));
  const layerOf = {};      // B: три среза квартала
  for (const who of ['lena', 'max', 'you']) { layerOf[who] = new T.Group(); scene.add(layerOf[who]); }

  const looks = cells.map(c => {
    const group = new T.Group();
    group.position.set(c.x, 0, c.z);
    const uniforms = { cA: { value: new T.Color(COLORS.a) }, cB: { value: new T.Color(COLORS.b) }, take: { value: c.clan === A ? 1 : 0 }, alpha: { value: 0.5 } };
    const fill = new T.Mesh(fillShape, own(new T.ShaderMaterial({ ...fillShader, uniforms, clipping: true, transparent: true, depthWrite: false, side: T.DoubleSide })));
    fill.position.y = 0.012;
    const lineOf = (geometry, color) => {
      const near = new T.Mesh(geometry, overlay({ color })), ghost = new T.Mesh(geometry, overlay({ color, opacity: 0.38, depthTest: false }));
      near.position.y = ghost.position.y = 0.03; near.renderOrder = 2; ghost.renderOrder = 6;
      const g = new T.Group(); g.add(near, ghost); g.userData = { near, ghost }; return g;
    };
    const edgeA = lineOf(ring, COLORS.a), edgeB = lineOf(dashes, COLORS.b);
    const sign = kind => { const s = new T.Mesh(flat, overlay({ map: marks[kind], depthTest: false, opacity: 0.6 })); s.position.y = 0.05; s.renderOrder = 7; return s; };
    const signA = sign('a'), signB = sign('b');
    group.add(fill, edgeA, edgeB, signA, signB);
    (c.owner === 'rival' ? scene : layerOf[c.owner]).add(group);
    return { c, group, uniforms, edgeA, edgeB, signA, signB, fill };
  });
  // Прозрачные плиты срезов для варианта B.
  const glass = {};
  for (const who in layerOf) {
    const mesh = new T.InstancedMesh(ring, overlay({ color: '#fff', opacity: 0.3 }), cells.length);
    const pane = new T.InstancedMesh(fillShape, overlay({ color: '#fff', opacity: 0.05 }), cells.length);
    cells.forEach((c, n) => { m4.makeTranslation(c.x, 0, c.z); mesh.setMatrixAt(n, m4); pane.setMatrixAt(n, m4); });
    layerOf[who].add(mesh, pane);
    glass[who] = [mesh, pane];
  }

  /* ---- Маршруты: лента растёт вслед за бегуном ---------------------------------- */
  function ribbon(route, color, width, parent) {
    const N = 240, v = [], index = [];
    for (let n = 0; n <= N; n++) {
      const a = route.point(Math.max(0, (n - 0.5) / N)), b = route.point(Math.min(1, (n + 0.5) / N)), p = route.point(n / N);
      const l = Math.hypot(b.x - a.x, b.z - a.z) || 1, nx = -(b.z - a.z) / l * width / 2, nz = (b.x - a.x) / l * width / 2;
      v.push(p.x + nx, 0, p.z + nz, p.x - nx, 0, p.z - nz);
      if (n < N) index.push(n * 2, n * 2 + 1, n * 2 + 2, n * 2 + 1, n * 2 + 3, n * 2 + 2);
    }
    const g = own(new T.BufferGeometry());
    g.setAttribute('position', new T.Float32BufferAttribute(v, 3)); g.setIndex(index);
    const near = new T.Mesh(g, overlay({ color })), ghost = new T.Mesh(g, overlay({ color, depthTest: false, opacity: 0.45 }));
    near.renderOrder = 8; ghost.renderOrder = 7; near.frustumCulled = ghost.frustumCulled = false;
    near.position.y = ghost.position.y = 0.06;
    parent.add(near, ghost);
    return { route, show(t, bright) { g.setDrawRange(0, Math.round(t * N) * 6); near.visible = ghost.visible = t > 0; near.material.opacity = bright; ghost.material.opacity = 0.45 * bright; } };
  }
  const duelRoutes = new T.Group();
  scene.add(duelRoutes);
  const lines = {
    duel: { lena: ribbon(routes.duel.lena, COLORS.lena, 0.13, duelRoutes), max: ribbon(routes.duel.max, COLORS.max, 0.13, duelRoutes), rival: ribbon(routes.duel.rival, COLORS.b, 0.18, duelRoutes), you: ribbon(routes.duel.you, COLORS.you, 0.2, duelRoutes) },
    layers: Object.fromEntries(['lena', 'max', 'you'].map(who => [who, ribbon(routes.layers[who], COLORS[who], 0.2, layerOf[who])])),
  };

  /* ---- Фигура бегуна -------------------------------------------------------------- */
  // Позы шага: [доля цикла, бедро вперёд, сгиб колена]. Шаг зависит от пути, не от времени.
  const RUN = [[0, 32, 14], [0.13, 12, 38], [0.32, -24, 14], [0.46, -20, 62], [0.6, 14, 112], [0.76, 52, 92], [0.9, 48, 34], [1, 32, 14]];
  const pose = t => { t = ((t % 1) + 1) % 1; let n = 0; while (RUN[n + 1][0] < t) n++; const a = RUN[n], b = RUN[n + 1], k = ease((t - a[0]) / (b[0] - a[0])); return [1, 2].map(i => (a[i] + (b[i] - a[i]) * k) * Math.PI / 180); };
  const pin = own(new T.RingGeometry(0.2, 0.3, 32).rotateX(-Math.PI / 2));
  function runner(color) {
    const root = new T.Group(), body = new T.Group();
    const main = own(new T.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.35 }));
    const limb = (len, r) => { const joint = new T.Group(), mesh = new T.Mesh(own(new T.CapsuleGeometry(r, len, 4, 10).translate(0, -len / 2, 0)), main); mesh.renderOrder = 10; joint.add(mesh); return joint; };
    const legs = [-1, 1].map(s => { const hip = limb(0.25, 0.048), knee = limb(0.24, 0.036), foot = limb(0.07, 0.028); hip.position.set(s * 0.06, 0, 0); knee.position.y = -0.25; foot.position.y = -0.25; foot.rotation.x = -1.4; hip.add(knee); knee.add(foot); body.add(hip); return { hip, knee }; });
    const arms = [-1, 1].map(s => { const top = limb(0.15, 0.032), low = limb(0.14, 0.026); top.position.set(s * 0.12, 0.3, 0); low.position.y = -0.15; low.rotation.x = -1.6; top.add(low); body.add(top); return top; });
    const torso = limb(0.28, 0.082); torso.position.y = 0.3; body.add(torso);
    const head = new T.Mesh(own(new T.SphereGeometry(0.078, 16, 12)), main); head.position.y = 0.48; head.renderOrder = 10; body.add(head);
    const halo = new T.Mesh(pin, overlay({ color, depthTest: false })); halo.position.y = 0.07; halo.renderOrder = 9;
    body.rotation.x = 0.14;
    root.add(body, halo);
    scene.add(root);
    return {
      root,
      put(route, t, size) {
        const at = route.point(t), phase = at && t * route.length * 0.9;
        root.position.set(at.x, 0, at.z);
        root.rotation.y = at.dir;
        root.scale.setScalar(size);
        const [p, q] = [pose(phase), pose(phase + 0.5)];
        [p, q].forEach(([hip, knee], n) => { legs[n].hip.rotation.x = -hip; legs[n].knee.rotation.x = knee; });
        const reach = (h, k) => Math.cos(h) * 0.25 + Math.cos(h - k) * 0.25;
        body.position.y = Math.max(reach(...p), reach(...q)) + 0.05;
        const swing = Math.cos(phase * Math.PI * 2) * 0.7;
        arms[0].rotation.x = swing; arms[1].rotation.x = -swing;
      },
    };
  }
  const you = runner(COLORS.you), rival = runner(COLORS.b);

  /* ---- Камера: ключевые кадры по прогрессу -------------------------------------- */
  // [p, глаз xyz, взгляд xyz, угол]
  const SHOTS = {
    a: {
      wide: [[0, -9, 17, 23, 0.5, 0, -0.5, 32], [0.15, -7, 13, 17, 0.4, 0, -0.4, 32], [0.36, -3, 17, 15, 0.2, 0, -0.2, 32], [0.44, -9, 6.2, 9.5, -3.4, 0.2, 0, 32], [0.68, -0.5, 6.2, 9.5, 2.2, 0.2, 0, 32], [0.73, -1, 9, 11, 0.3, 0, 0, 32], [0.85, 0, 9.5, 11.5, 0.3, 0, 0, 32], [1, 5, 20, 22, 0.8, 0, -0.6, 32]],
      tall: [[0, -5, 21, 25, 0, 0, 0, 36], [0.15, -3, 17, 17, 0, 0, 0.4, 36], [0.36, 0, 20, 14, 0, 0, 0.2, 36], [0.44, -7, 8, 10, -4.4, 0.2, 0, 36], [0.68, 1, 8, 10, 2.7, 0.2, 0, 36], [0.73, 0, 15, 14, 0, 0, 0, 36], [0.85, 0, 15.5, 14.5, 0, 0, 0, 36], [1, 2, 25, 24, 0.3, 0, -0.2, 36]],
    },
    b: {
      wide: [[0, -20, 15, 25, 0.5, 3.6, -0.4, 34], [0.56, -12, 17, 25, 0.5, 2.4, -0.4, 34], [0.8, -5, 20, 24, 0.5, 0.5, -0.5, 34], [1, 0, 23, 20, 0.5, 0, -0.5, 34]],
      tall: [[0, -6, 26, 27, 0, 0, -0.2, 38], [0.8, -2, 27, 25, 0, 0, -0.2, 38], [1, 0, 29, 22, 0, 0, -0.2, 38]],
    },
    c: {
      wide: [[0, 0, 0, 0, 0, 0, 0, 34], [1, 0, 0, 0, 0, 0, 0, 34]],
      tall: [[0, 0, 0, 0, 0, 0, 0, 38], [1, 0, 0, 0, 0, 0, 0, 38]],
    },
  };
  const camera = new T.PerspectiveCamera(32, 1, 0.5, 120);
  const camera2 = camera.clone();
  function shoot(cam, keys, p) {
    let n = 0;
    while (n < keys.length - 2 && keys[n + 1][0] <= p) n++;
    const k = ease(span(p, keys[n][0], keys[n + 1][0])), v = keys[n].map((a, i) => a + (keys[n + 1][i] - a) * k);
    cam.position.set(v[1], v[2], v[3]); cam.fov = v[7]; cam.updateProjectionMatrix(); cam.lookAt(v[4], v[5], v[6]);
    cam.updateMatrixWorld();
  }
  // C: два угла зрения сходятся в один. side −1 — наш клан, +1 — соперники.
  function shootSide(cam, side, p, tall) {
    const k = ease(span(p, 0.12, 0.84));
    const from = tall ? [side < 0 ? -11 : 15, 12, 12] : side < 0 ? [-15, 6.4, 10.5] : [19, 8.5, 12], to = tall ? [0, 25, 23] : [0, 21, 21];
    const look = [(side < 0 ? -4.2 : 8) * (1 - k), 0, -0.3];
    cam.position.set(...from.map((a, i) => a + (to[i] - a) * k)); cam.fov = tall ? 38 : 33;
    cam.updateProjectionMatrix(); cam.lookAt(...look); cam.updateMatrixWorld();
  }

  /* ---- Размер и тема --------------------------------------------------------------- */
  let width = 1, height = 1, offset = 0, look = THEME.dark, dirtyShadow = true;
  function resize(w, h, shift) {
    width = w; height = h; offset = shift;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, small ? 1.75 : 2));
    renderer.setSize(w, h, false);
    for (const c of [camera, camera2]) c.aspect = w / h;
  }
  const buildingBase = boxes.map(() => 0.88 + random() * 0.2), tint = new T.Color(), clanColor = { a: new T.Color(COLORS.a), b: new T.Color(COLORS.b) };
  function theme(name) {
    look = THEME[name];
    paintMap(look);
    sideMaterial.color.set(look.side);
    spots.forEach((s, n) => trees.setColorAt(n, tint.set(look.tree).multiplyScalar(0.85 + (n % 5) * 0.07)));
    trees.instanceColor.needsUpdate = true;
    sky.color.set(look.sky); sky.groundColor.set(look.ground); sky.intensity = look.skyK;
    sun.color.set(look.sun); sun.intensity = look.sunK;
    for (const who in glass) { glass[who][0].material.color.set(look.ink); glass[who][1].material.color.set(look.ink); }
    dirtyShadow = true;
  }

  /* ---- Кадр ------------------------------------------------------------------------- */
  const vector = new T.Vector3();
  const project = (cam, px, py, pz) => { vector.set(px, py, pz).project(cam); return { x: (vector.x + 1) / 2 * width, y: (1 - vector.y) / 2 * height, on: vector.z < 1 && Math.abs(vector.x) < 1.05 && Math.abs(vector.y) < 1.05 }; };

  /** focus: null — все, 'mine' — только мой маршрут, имя — вклад участника; view: сторона в C. */
  function draw(variant, p, { focus = null, view = null } = {}) {
    const s = state(variant, p), tall = width / height < 0.85, b = variant === 'b';
    const merged = b ? s.merge : 0;

    // Соты.
    looks.forEach(l => {
      const { c } = l, n = contested.indexOf(c), take = b ? (c.owner === 'rival' && n < 0 ? 0 : 1) : n >= 0 ? s.take[n] : c.clan === A ? 1 : 0;
      const who = n >= 0 && (b || take > 0.5) ? 'you' : c.owner;
      const personal = b && who !== 'rival';
      // В B сота появляется, когда по ней пробежали.
      const shown = !b ? 1 : who === 'rival' ? 0.35 + 0.65 * merged : ease(span(s.run[who], reach(c) - 0.03, reach(c)));
      const dim = focus && focus !== 'mine' && who !== focus ? 0.22 : 1;
      l.uniforms.take.value = take;
      l.uniforms.cA.value.set(COLORS.a);
      if (personal) l.uniforms.cA.value.set(COLORS[who]).lerp(tint.set(COLORS.a), merged * (focus ? 0 : 0.85));
      l.uniforms.alpha.value = look.fill * (n >= 0 ? 1.5 : 1) * (b && !merged ? 1.4 : 1) * shown * dim;
      const mine = take > 0.5;
      const paint = (edge, on, color) => { edge.visible = on && shown > 0.02; for (const k of ['near', 'ghost']) { edge.userData[k].material.color.set(color); edge.userData[k].material.opacity = (k === 'near' ? 1 : 0.4) * shown * dim; } };
      paint(l.edgeA, mine, personal ? COLORS[who] : COLORS.a);
      paint(l.edgeB, !mine, n >= 0 && p < 0.86 ? (look === THEME.dark ? '#FFFFFF' : '#0B1118') : COLORS.b);
      const flip = n >= 0 && !b ? Math.abs(take * 2 - 1) : 1;      // знак переворачивается вместе с сотой
      l.signA.visible = mine; l.signB.visible = !mine;
      for (const sign of [l.signA, l.signB]) {
        sign.scale.set(Math.max(0.01, flip), 1, 1);
        sign.material.color.set(look.ink);
        sign.material.opacity = (n >= 0 ? 0.95 : 0.3) * dim * (b ? shown * (who === 'rival' ? merged : merged) : 1);
      }
    });

    // Срезы в B опускаются на карту; на телефоне ложатся на неё сразу.
    const lift = tall ? 0.01 : 1;
    const drop = { lena: ease(span(p, 0.3, 0.4)), max: ease(span(p, 0.5, 0.6)), you: ease(span(p, 0.7, 0.8)) };
    const high = { lena: 2.6, max: 4.9, you: 7.2 };
    for (const who in layerOf) {
      layerOf[who].position.y = b ? high[who] * lift * (1 - drop[who]) : 0;
      glass[who][0].visible = glass[who][1].visible = b && !tall && drop[who] < 1;
      glass[who][0].material.opacity = 0.28 * (1 - drop[who]); glass[who][1].material.opacity = 0.05 * (1 - drop[who]);
      lines.layers[who].show(b ? s.run[who] : 0, focus && focus !== who ? 0.15 : 1);
    }

    // Дома слегка окрашены цветом хозяина соты; цвет идёт волной вместе с заливкой.
    boxes.forEach((box, n) => {
      const c = box.cell, i = contested.indexOf(c);
      let clan = c.clan;
      if (i >= 0) clan = b || box.bx - c.x < -1.9 + 3.8 * s.take[i] ? 'a' : 'b';
      tint.set(look.building).multiplyScalar(buildingBase[n]);
      if (!b || merged) tint.lerp(clanColor[clan], (look === THEME.dark ? 0.1 : 0.12) * (b ? merged : 1));
      city.setColorAt(n, tint);
    });
    city.instanceColor.needsUpdate = true;

    duelRoutes.visible = !b;
    if (!b) for (const who in lines.duel) {
      const t = who === 'rival' && variant !== 'c' ? 0 : s.run[who];
      const bright = focus === 'mine' ? (who === 'you' ? 1 : 0.12) : variant === 'c' && (who === 'lena' || who === 'max') ? 0.35 : 1;
      lines.duel[who].show(t, bright);
    }
    const size = variant === 'c' ? 1.5 : tall ? 1.6 : 1.35;
    you.root.visible = !b && s.run.you > 0; rival.root.visible = variant === 'c';
    if (!b) you.put(routes.duel.you, s.run.you, size);
    if (variant === 'c') rival.put(routes.duel.rival, s.run.rival, size);

    // Камера.
    renderer.shadowMap.needsUpdate = dirtyShadow; dirtyShadow = false;
    const shift = cam => { cam.clearViewOffset(); if (offset && variant !== 'c') cam.setViewOffset(width, height, -offset, 0, width, height); };
    renderer.clippingPlanes = [];
    renderer.autoClear = true;
    let split = false;
    const half = (cam, side) => { // плоскость через глаз и диагональ экрана
      const ray = (nx, ny) => new T.Vector3(nx, ny, 0.5).unproject(cam).sub(cam.position);
      const normal = ray(0.2, 1).cross(ray(-0.2, -1)).normalize().multiplyScalar(side);
      const plane = new T.Plane().setFromNormalAndCoplanarPoint(normal, cam.position);
      if (plane.distanceToPoint(new T.Vector3(side * 0.8, 0, 0.5).unproject(cam)) < 0) plane.negate();
      return plane;
    };
    if (variant === 'c') {
      const side = view === 'b' ? 1 : -1;
      if (view || tall) { shift(camera); shootSide(camera, side, p, tall); renderer.render(scene, camera); }
      else {
        split = true;
        shift(camera); shift(camera2);
        shootSide(camera, -1, p, false); shootSide(camera2, 1, p, false);
        renderer.clippingPlanes = [half(camera, -1)]; renderer.render(scene, camera);
        renderer.autoClear = false; renderer.shadowMap.needsUpdate = false;
        renderer.clippingPlanes = [half(camera2, 1)]; renderer.render(scene, camera2);
      }
    } else { shift(camera); shoot(camera, SHOTS[variant][tall ? 'tall' : 'wide'], p); renderer.render(scene, camera); }

    // Подписи.
    const tags = [];
    const tag = (id, cam, at, up) => tags.push({ id, ...project(cam, at.x, up, at.z) });
    if (b) for (const who of ['lena', 'max', 'you']) { if (s.run[who] > 0) tag(who, camera, routes.layers[who].point(s.run[who]), layerOf[who].position.y + 0.5); }
    else {
      if (s.run.you > 0) tag('you', camera, routes.duel.you.point(s.run.you), size * 1.25);
      if (variant === 'a' && p < 0.44) for (const who of ['lena', 'max']) if (s.run[who] > 0) tag(who, camera, routes.duel[who].point(s.run[who]), 0.35);
      if (variant === 'c') tag('rival', split ? camera2 : camera, routes.duel.rival.point(s.run.rival), size * 1.25);
      if (variant === 'a' && p < 0.72) contested.forEach((c, n) => tag('cell' + n, camera, { x: c.x, z: c.z + (tall ? 1.5 : 1.45) }, 0.1));
    }
    // На разделённом экране подпись остаётся только на своей половине.
    if (split) tags.forEach(q => { const edge = width * (0.6 - 0.2 * q.y / height); q.on = q.on && (q.id === 'rival' ? q.x > edge + 30 : q.x < edge - 20); });
    return { state: s, tags, split: split ? 1 - ease(span(p, 0.74, 0.84)) : 0 };
  }
  return {
    resize, theme, draw, info: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, buildings: boxes.length }),
    destroy() { trash.forEach(t => t.dispose()); renderer.dispose(); },
  };
}
