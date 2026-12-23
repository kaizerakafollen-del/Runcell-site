/* =========================================================================
   city.js — первый экран главной: пробежка по 3D-городу.

   Прокрутка страницы ведёт бегуна по замкнутому маршруту. Соты, через
   которые он прошёл, закрашиваются; положение камеры, соты и цифры в
   панели — чистая функция прокрутки, поэтому назад всё отматывается.
   Кадры рисуются, только пока страницу двигают.

   Город выдуман и собирается кодом: ни одной 3D-модели не загружается.
   Днём и ночью (светлая и тёмная тема) он выглядит по-разному.

   Разметка — _includes/run.html. Класс is-live ставит короткий скрипт в
   ней же, если есть WebGL; без него остаются картинка и обычный текст.
   ========================================================================= */

const HEX = 5;                       // радиус соты в единицах сцены
const METRES = 300 / (HEX * Math.sqrt(3)); // между центрами сот H3 9 около 300 м
const BLOCK = 3.2;                   // шаг улиц
// Маршрут в перекрёстках: петля, которая возвращается к старту.
const ROUTE = [[0, 0], [7, 0], [7, -3], [12, -3], [12, 3], [9, 3], [9, 7], [2, 7], [2, 4], [-2, 4], [-2, 0], [0, 0]];
const CENTER = [16.5, 6.5];

// Прокрутка 0…1: когда бег начинается и когда заканчивается.
const RUN_FROM = 0.05, RUN_TO = 0.86;

/* Камера по прокрутке: азимут и высота в градусах, расстояние и доля,
   с которой взгляд держится за бегуна (0 — центр города). */
const SHOTS = [
  { at: 0.00, turn: -38, tilt: 21, far: 47, hold: 0.72, lift: 7.5 },
  { at: 0.11, turn: -22, tilt: 35, far: 31, hold: 1, lift: 0 },
  { at: 0.28, turn: -36, tilt: 40, far: 31, hold: 1, lift: 0 },
  { at: 0.46, turn: -72, tilt: 36, far: 34, hold: 1, lift: 0 },
  { at: 0.64, turn: -128, tilt: 44, far: 42, hold: 0.8, lift: 0 },
  { at: 0.80, turn: -168, tilt: 40, far: 34, hold: 1, lift: 0 },
  { at: 0.92, turn: -180, tilt: 74, far: 86, hold: 0, lift: 0 },
  { at: 1.00, turn: -180, tilt: 78, far: 88, hold: 0, lift: 0 },
];

const LOOKS = {
  dark: {
    sky: 0x080c12, street: 0x2c3744, block: 0x111820, house: 0x4a5a6b, park: 0x14291f, water: 0x0b2236,
    grid: 0x9fb4c8, gridAlpha: 0.10, sun: 0xbcd4ff, sunPower: 1.9, fill: 0x3f5670, ground: 0x0a0e14, fillPower: 1.6,
    windows: 1, fog: [58, 150], mine: 0xccff40, cellAlpha: 0.4,
  },
  light: {
    sky: 0xe9eeef, street: 0xffffff, block: 0xd3dbdd, house: 0xf6f8f8, park: 0xa9cf9a, water: 0x9fcbe6,
    grid: 0x2a3a44, gridAlpha: 0.13, sun: 0xfff3dc, sunPower: 2.7, fill: 0xdfeaf2, ground: 0xb4bfc2, fillPower: 1.7,
    windows: 0, fog: [70, 175], mine: 0x9fe000, cellAlpha: 0.5,
  },
};
const RIVAL = 0xff6b35, CLAN = 0x12b5a6, ROUTE_COLOR = 0x1e90ff, RELIC = 0xffc531;

const section = document.querySelector('.run.is-live');
if (section) {
  import('/assets/vendor/three-0.188.0.min.js')
    .then(T => start(section, T))
    .catch(error => {
      section.classList.remove('is-live');
      console.warn('city.js:', error);
    });
}

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = t => t * t * (3 - 2 * t);
const mix = (a, b, t) => a + (b - a) * t;

/* ---- Соты: осевые координаты, плоская вершина ----------------------------- */
const hexCenter = (q, r) => [1.5 * HEX * q, Math.sqrt(3) * HEX * (r + q / 2)];
function hexAt(x, z) {
  const q = x / (1.5 * HEX), r = z / (Math.sqrt(3) * HEX) - q / 2, s = -q - r;
  let a = Math.round(q), b = Math.round(r), c = Math.round(s);
  const da = Math.abs(a - q), db = Math.abs(b - r), dc = Math.abs(c - s);
  if (da > db && da > dc) a = -b - c; else if (db > dc) b = -a - c;
  return [a, b];
}
const key = (q, r) => q + ',' + r;

function start(section, T) {
  const $ = s => section.querySelector(s);
  const stage = $('.run-stage'), canvas = $('canvas');
  const chapters = [...section.querySelectorAll('.run-chapter')];
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const city = buildCity(canvas, T);
  const number = new Intl.NumberFormat(document.documentElement.lang, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  let shown = -1, frame = 0;

  const progress = () => {
    const box = section.getBoundingClientRect();
    return clamp(-box.top / (box.height - stage.clientHeight));
  };

  function paint(p) {
    const info = city.render(p);
    $('[data-km]').textContent = number.format(info.km);
    $('[data-cells]').textContent = info.cells;
    section.classList.toggle('is-running', p > 0.03);
    section.classList.toggle('is-done', p > 0.9);
    chapters.forEach(ch => {
      const on = p >= +ch.dataset.from && p < +ch.dataset.to;
      ch.classList.toggle('is-on', on);
      ch.inert = !on;
    });
  }

  function tick() {
    frame = 0;
    const target = progress();
    // Камера догоняет прокрутку плавно, но не при «уменьшении движения».
    const next = shown < 0 || calm.matches || Math.abs(target - shown) < 0.0004 ? target : mix(shown, target, 0.14);
    if (next !== shown) { shown = next; paint(shown); }
    if (shown !== target) schedule();
  }
  const schedule = () => { if (!frame) frame = requestAnimationFrame(tick); };
  const repaint = () => { shown = -1; schedule(); };

  addEventListener('scroll', schedule, { passive: true });
  new ResizeObserver(() => { city.resize(); repaint(); }).observe(canvas);
  const theme = () => city.setLook(document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');
  new MutationObserver(() => { theme(); repaint(); })
    .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  theme();
  city.resize();
  tick();
  section.classList.add('is-ready');

  /* Кнопка ▶ прокручивает маршрут сама. Любой жест человека её останавливает. */
  const play = $('.run-play');
  let playing = 0;
  const stop = () => { cancelAnimationFrame(playing); playing = 0; section.classList.remove('is-playing'); };
  play.addEventListener('click', () => {
    if (playing) { stop(); return; }
    const top = section.getBoundingClientRect().top + scrollY;
    const length = section.offsetHeight - stage.clientHeight;
    if (calm.matches) { scrollTo({ top: top + length, behavior: 'instant' }); return; }
    let from = progress();
    if (from > 0.98) from = 0;
    const began = performance.now(), time = 26000 * (1 - from);
    section.classList.add('is-playing');
    const run = now => {
      const t = clamp((now - began) / time);
      scrollTo({ top: top + length * mix(from, 1, t), behavior: 'instant' });
      if (t < 1) playing = requestAnimationFrame(run); else stop();
    };
    playing = requestAnimationFrame(run);
  });
  ['wheel', 'touchstart', 'keydown'].forEach(type => addEventListener(type, e => {
    if (playing && !(play.contains(e.target))) stop();
  }, { passive: true }));
}


/* ---- Город ------------------------------------------------------------------ */

function buildCity(canvas, T) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;   // город неподвижен: тени считаются один раз
  const scene = new T.Scene();
  scene.background = new T.Color();
  scene.fog = new T.Fog(0, 1, 2);
  const camera = new T.PerspectiveCamera(38, 1, 0.5, 260);

  let seed = 20261223;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const dummy = new T.Object3D(), tmp = new T.Color();

  /* Свет */
  const sun = new T.DirectionalLight();
  sun.position.set(CENTER[0] - 40, 62, CENTER[1] - 26);
  sun.target.position.set(CENTER[0], 0, CENTER[1]);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -52, right: 52, top: 52, bottom: -52, near: 10, far: 150 });
  sun.shadow.normalBias = 0.05;
  const fill = new T.HemisphereLight();
  scene.add(sun, sun.target, fill);

  /* Земля и река */
  const flat = (w, h, material, y) => {
    const m = new T.Mesh(new T.PlaneGeometry(w, h), material);
    m.rotation.x = -Math.PI / 2;
    m.position.set(CENTER[0], y, CENTER[1]);
    m.receiveShadow = true;
    scene.add(m);
    return m;
  };
  const street = new T.MeshLambertMaterial(), water = new T.MeshStandardMaterial({ roughness: 0.25, metalness: 0.2 });
  flat(420, 420, street, 0);
  const riverAt = x => 34 + Math.sin(x * 0.055) * 7;
  const riverShape = new T.Shape();
  for (let x = -140; x <= 170; x += 5) riverShape[x === -140 ? 'moveTo' : 'lineTo'](x, -(riverAt(x) - 5));
  for (let x = 170; x >= -140; x -= 5) riverShape.lineTo(x, -(riverAt(x) + 5));
  const river = new T.Mesh(new T.ShapeGeometry(riverShape), water);
  river.rotation.x = -Math.PI / 2;
  river.position.y = 0.03;
  scene.add(river);

  /* Кварталы, дома, деревья */
  const blocks = [], parks = [], houses = [], trees = [];
  for (let i = -19; i <= 29; i++) {
    for (let j = -23; j <= 27; j++) {
      const x = (i + 0.5) * BLOCK, z = (j + 0.5) * BLOCK;
      if (Math.abs(z - riverAt(x)) < 6.6) continue;
      const park = (i >= 3 && i <= 5 && j >= 2 && j <= 4) || random() < 0.05;
      (park ? parks : blocks).push([x, z]);
      if (park) {
        for (let k = 0; k < 9; k++) trees.push([x + (random() - 0.5) * 2.2, z + (random() - 0.5) * 2.2, 0.35 + random() * 0.4]);
        continue;
      }
      // Чем ближе к двум «центрам», тем выше дома.
      const core = Math.exp(-((x - 30) ** 2 + (z + 24) ** 2) / 420) + 0.8 * Math.exp(-((x + 24) ** 2 + (z - 4) ** 2) / 260);
      const split = random() < 0.55 ? 2 : random() < 0.5 ? 1 : 3;
      const size = 2.45 / split;
      for (let a = 0; a < split; a++) for (let b = 0; b < split; b++) {
        if (random() < 0.12) continue;
        const h = 0.35 + random() * 0.9 + core * (1 + random() * 6) * (split === 3 ? 0.6 : 1);
        houses.push([x + (a - (split - 1) / 2) * size, z + (b - (split - 1) / 2) * size, size * (0.72 + random() * 0.16), h, size * (0.72 + random() * 0.16)]);
      }
    }
  }
  const unit = new T.BoxGeometry(1, 1, 1);
  unit.translate(0, 0.5, 0);
  const many = (geometry, material, list, put, cast) => {
    const mesh = new T.InstancedMesh(geometry, material, list.length);
    list.forEach((item, n) => { dummy.rotation.set(0, 0, 0); put(item); dummy.updateMatrix(); mesh.setMatrixAt(n, dummy.matrix); });
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  };
  const slab = ([x, z]) => { dummy.position.set(x, 0, z); dummy.scale.set(2.6, 0.06, 2.6); };
  const blockMaterial = new T.MeshLambertMaterial(), parkMaterial = new T.MeshLambertMaterial();
  many(unit, blockMaterial, blocks, slab, false);
  many(unit, parkMaterial, parks, slab, false);
  const treeMaterial = new T.MeshLambertMaterial({ color: 0x3f8f55 });
  const cone = new T.ConeGeometry(0.42, 1, 6);
  cone.translate(0, 0.5, 0);
  many(cone, treeMaterial, trees, ([x, z, s]) => { dummy.position.set(x, 0.05, z); dummy.scale.set(s, s * 1.7, s); }, true);

  // Окна ночью: сетка по координатам стены, часть клеток светится.
  const windows = { value: 0 };
  const houseMaterial = new T.MeshLambertMaterial();
  houseMaterial.onBeforeCompile = shader => {
    shader.uniforms.windows = windows;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWall; varying vec3 vSide;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWall = (instanceMatrix * vec4(position, 1.)).xyz; vSide = normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWall; varying vec3 vSide; uniform float windows;')
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
        if (windows > 0. && vSide.y < .5) {
          vec2 w = vec2(abs(vSide.x) > .5 ? vWall.z : vWall.x, vWall.y) * vec2(5.5, 6.);
          vec2 f = fract(w), c = floor(w);
          float lit = step(.66, fract(sin(dot(c, vec2(12.9898, 78.233)) + floor(vWall.x * .6) * 3.1) * 43758.5453));
          float box = step(.22, f.x) * step(f.x, .74) * step(.25, f.y) * step(f.y, .72);
          float near = clamp(1.3 - gl_FragCoord.z / gl_FragCoord.w / 90., 0., 1.);
          gl_FragColor.rgb += vec3(1., .78, .46) * lit * box * near * .62 * windows;
        }`);
  };
  const houseMesh = many(unit, houseMaterial, houses, ([x, z, w, h, d]) => { dummy.position.set(x, 0.05, z); dummy.scale.set(w, h, d); }, true);

  /* Маршрут со скруглёнными углами */
  const path = new T.CurvePath();
  const pts = ROUTE.map(([x, z]) => new T.Vector3(x * BLOCK, 0.2, z * BLOCK));
  let from = pts[0].clone();
  for (let n = 1; n < pts.length; n++) {
    const a = pts[n], b = pts[n + 1];
    if (!b) { path.add(new T.LineCurve3(from, a)); break; }
    const inP = a.clone().add(from.clone().sub(a).normalize().multiplyScalar(0.7));
    const outP = a.clone().add(b.clone().sub(a).normalize().multiplyScalar(0.7));
    path.add(new T.LineCurve3(from, inP));
    path.add(new T.QuadraticBezierCurve3(inP, a, outP));
    from = outP;
  }
  const length = path.getLength(), SEGMENTS = 900;
  const routeGeometry = new T.TubeGeometry(path, SEGMENTS, 0.17, 6);
  const route = new T.Mesh(routeGeometry, new T.MeshBasicMaterial({ color: ROUTE_COLOR, fog: false }));
  route.frustumCulled = false;
  scene.add(route);

  /* Бегун — синяя точка с белой каймой, как на карте в приложении */
  const runner = new T.Group();
  const disc = (r, color, y, alpha = 1) => {
    const m = new T.Mesh(new T.CircleGeometry(r, 40), new T.MeshBasicMaterial({ color, transparent: alpha < 1, opacity: alpha, depthTest: false, fog: false }));
    m.rotation.x = -Math.PI / 2; m.position.y = y; m.renderOrder = 10 + y;
    runner.add(m);
  };
  disc(1.9, ROUTE_COLOR, 0.3, 0.22); disc(0.86, 0xffffff, 0.4); disc(0.62, ROUTE_COLOR, 0.5);
  scene.add(runner);

  /* ---- Соты ---- */
  const cells = new Map();
  for (let q = -9; q <= 13; q++) for (let r = -13; r <= 13; r++) {
    const [x, z] = hexCenter(q, r);
    if ((x - CENTER[0]) ** 2 + (z - CENTER[1]) ** 2 > 60 ** 2 || Math.abs(z - riverAt(x)) < 5) continue;
    cells.set(key(q, r), { q, r, x, z, houses: [], state: '' });
  }
  houses.forEach(([x, z], n) => { const c = cells.get(key(...hexAt(x, z))); if (c) c.houses.push(n); });

  // Когда бегун входит в каждую соту. Короткий срез угла не считается.
  const entered = new Map(), dwell = new Map();
  for (let n = 0; n <= 1200; n++) {
    const p = path.getPointAt(n / 1200), k = key(...hexAt(p.x, p.z));
    if (!entered.has(k)) entered.set(k, n / 1200);
    dwell.set(k, (dwell.get(k) || 0) + 1);
  }
  for (const [k, n] of dwell) if (n < 14) entered.delete(k);
  const order = [...entered.keys()];

  const near = ([q, r]) => [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]].map(([a, b]) => key(q + a, r + b));
  const free = k => cells.has(k) && !entered.has(k);
  const parse = k => k.split(',').map(Number);
  const pick = (a, b) => order.filter(k => entered.get(k) >= a && entered.get(k) < b);
  // Соперник держит соты вокруг второй четверти маршрута, клан — вокруг третьей.
  const rivalPath = pick(0.24, 0.42), rivalOut = new Set(rivalPath.flatMap(k => near(parse(k))).filter(free));
  const clanOut = [...new Set(pick(0.5, 0.74).flatMap(k => near(parse(k))).filter(k => free(k) && !rivalOut.has(k)))];
  // Соты у старта уже свои: захвачены в прошлые прогулки.
  const home = new Set(pick(0, 0.02).concat(pick(0.95, 1)).flatMap(k => near(parse(k))).filter(k => free(k) && !clanOut.includes(k)));
  const relics = pick(0.76, 1).filter((_, n) => n % 2 === 0).slice(0, 3);

  const corner = [...Array(6)].map((_, n) => [Math.cos(n * Math.PI / 3), Math.sin(n * Math.PI / 3)]);
  const hexShape = k => {
    const s = new T.Shape();
    corner.forEach(([x, y], n) => s[n ? 'lineTo' : 'moveTo'](x * k, y * k));
    s.closePath();
    return s;
  };
  const frameShape = (outer, inner) => { const s = hexShape(outer); s.holes.push(hexShape(inner)); return s; };
  const lay = g => g.rotateX(-Math.PI / 2);
  const plate = lay(new T.ShapeGeometry(hexShape(HEX * 0.985))), edge = lay(new T.ShapeGeometry(frameShape(HEX * 0.99, HEX * 0.93)));
  const wall = new T.CylinderGeometry(HEX * 0.985, HEX * 0.985, 1, 6, 1, true);
  wall.rotateY(Math.PI / 6);
  wall.translate(0, 0.5, 0);

  const gridMaterial = new T.MeshBasicMaterial({ transparent: true, depthWrite: false });
  const thin = lay(new T.ShapeGeometry(frameShape(HEX * 1.0, HEX * 0.972)));
  many(thin, gridMaterial, [...cells.values()], c => { dummy.position.set(c.x, 0.1, c.z); dummy.scale.setScalar(1); }, false).receiveShadow = false;

  // У каждой соты, которая может закраситься, свои пластина, кромка и стенка.
  const colored = new Set([...order, ...rivalOut, ...clanOut, ...home]);
  for (const k of colored) {
    const c = cells.get(k);
    if (!c) continue;
    const material = (alpha, extra) => new T.MeshBasicMaterial({ transparent: true, opacity: alpha, depthWrite: false, ...extra });
    c.fill = new T.Mesh(plate, material(0.3));
    c.edge = new T.Mesh(edge, material(1));
    c.wall = new T.Mesh(wall, new T.ShaderMaterial({
      uniforms: { color: { value: new T.Color() }, alpha: { value: 0 } },
      vertexShader: 'varying float h; void main(){ h = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying float h; uniform vec3 color; uniform float alpha; void main(){ gl_FragColor = vec4(color, alpha * pow(1. - h, 1.6)); }',
      transparent: true, depthWrite: false, side: T.DoubleSide,
    }));
    c.group = new T.Group();
    c.group.position.set(c.x, 0.13, c.z);
    c.edge.position.y = 0.02;
    c.group.add(c.fill, c.edge, c.wall);
    scene.add(c.group);
  }

  /* Реликвии: золотая сота над кварталом и луч под ней */
  const relicMeshes = relics.map(k => {
    const c = cells.get(k), g = new T.Group();
    const gem = new T.Mesh(new T.ExtrudeGeometry(hexShape(0.95), { depth: 0.35, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.12, bevelSegments: 3 }),
      new T.MeshStandardMaterial({ color: RELIC, emissive: RELIC, emissiveIntensity: 0.45, roughness: 0.35 }));
    gem.position.y = 5.2;
    const beam = new T.Mesh(new T.CylinderGeometry(0.16, 0.5, 5, 12, 1, true),
      new T.MeshBasicMaterial({ color: RELIC, transparent: true, opacity: 0.35, depthWrite: false, side: T.DoubleSide }));
    beam.position.y = 2.5;
    g.add(gem, beam);
    g.position.set(c.x, 0, c.z);
    scene.add(g);
    return { g, gem, at: entered.get(k) };
  });

  /* ---- Состояние сот как функция пройденной доли маршрута ---- */
  let look = LOOKS.dark;
  const houseBase = new T.Color(), paintTo = new T.Color();

  function ownerAt(k, u) {
    const at = entered.get(k);
    if (at !== undefined && u >= at) return { color: look.mine, t: clamp((u - at) / 0.02) , mine: true };
    if (home.has(k)) return { color: look.mine, t: 1 };
    if (rivalOut.has(k) || rivalPath.includes(k)) return { color: RIVAL, t: 1 };
    const n = clanOut.indexOf(k);
    if (n >= 0) return { color: CLAN, t: clamp((u - 0.5 - n * 0.012) / 0.03) };
    return { color: 0, t: 0 };
  }

  function colorCells(u) {
    let mine = 0, dirty = false;
    for (const k of colored) {
      const c = cells.get(k);
      if (!c) continue;
      const { color, t, mine: own } = ownerAt(k, u);
      if (own) mine++;
      const state = color + ':' + t.toFixed(2);
      if (c.state === state) continue;
      c.state = state;
      const v = ease(t);
      c.group.visible = v > 0;
      c.fill.material.color.set(color); c.fill.material.opacity = look.cellAlpha * v;
      c.fill.scale.setScalar(0.3 + 0.7 * v);
      c.edge.material.color.set(color); c.edge.material.opacity = v;
      c.wall.material.uniforms.color.value.set(color);
      c.wall.material.uniforms.alpha.value = 0.5 * v;
      c.wall.scale.y = 0.2 + 2.2 * v + Math.sin(t * Math.PI) * 3;  // всплеск в момент захвата
      paintTo.set(color);
      for (const n of c.houses) houseMesh.setColorAt(n, tmp.copy(houseBase).lerp(paintTo, 0.82 * v));
      dirty = true;
    }
    if (dirty) houseMesh.instanceColor.needsUpdate = true;
    return mine;
  }

  const spot = new T.Vector3(), aim = new T.Vector3();

  function render(p) {
    const u = clamp((p - RUN_FROM) / (RUN_TO - RUN_FROM));
    path.getPointAt(u, spot);
    runner.position.set(spot.x, 0, spot.z);
    routeGeometry.setDrawRange(0, Math.floor(u * SEGMENTS) * 36);
    const mine = colorCells(u);
    for (const r of relicMeshes) {
      const taken = clamp((u - r.at) / 0.03);
      r.g.visible = u > 0.62 && taken < 1;
      r.g.position.y = ease(taken) * 5;
      r.gem.rotation.y = u * 40;
    }

    let n = 0;
    while (n < SHOTS.length - 2 && p > SHOTS[n + 1].at) n++;
    const a = SHOTS[n], b = SHOTS[n + 1], t = ease(clamp((p - a.at) / (b.at - a.at)));
    const v = name => mix(a[name], b[name], t);
    // Телефон держат вертикально: бегун всегда по центру, камера дальше, а на
    // финальной карте петля разворачивается вдоль экрана.
    const tall = camera.aspect < 1, map = 1 - v('hold');
    const hold = tall && p < 0.5 ? 1 : v('hold');
    const far = v('far') * (tall ? 1.3 : 1);
    const turn = (v('turn') + (tall && p > 0.5 ? 90 * map : 0)) * Math.PI / 180, tilt = v('tilt') * Math.PI / 180;
    aim.set(mix(CENTER[0], spot.x, hold), v('lift'), mix(CENTER[1], spot.z, hold));
    // Карта чуть выше центра: снизу её закрывает панель.
    if (p > 0.8 && !tall) aim.z -= 1 * map;
    camera.position.set(aim.x + Math.sin(turn) * Math.cos(tilt) * far, aim.y + Math.sin(tilt) * far, aim.z + Math.cos(turn) * Math.cos(tilt) * far);
    camera.lookAt(aim);
    // С высоты дымка отодвигается, иначе финальная карта тонет в ней.
    const high = Math.max(0, far - 50) * 1.4;
    scene.fog.near = look.fog[0] + high;
    scene.fog.far = look.fog[1] + high;
    renderer.render(scene, camera);
    return { km: u * length * METRES / 1000, cells: mine };
  }

  return {
    render,
    resize() {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return;
      renderer.setPixelRatio(Math.min(devicePixelRatio || 1, w < 800 ? 2 : 1.6));
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    },
    setLook(name) {
      look = LOOKS[name];
      scene.background.set(look.sky);
      scene.fog.color.set(look.sky);
      street.color.set(look.street); water.color.set(look.water);
      blockMaterial.color.set(look.block); parkMaterial.color.set(look.park);
      gridMaterial.color.set(look.grid); gridMaterial.opacity = look.gridAlpha;
      sun.color.set(look.sun); sun.intensity = look.sunPower;
      fill.color.set(look.fill); fill.groundColor.set(look.ground); fill.intensity = look.fillPower;
      windows.value = look.windows;
      houseBase.set(look.house);
      for (let n = 0; n < houses.length; n++) houseMesh.setColorAt(n, houseBase);
      houseMesh.instanceColor.needsUpdate = true;
      for (const c of cells.values()) c.state = '';
      renderer.shadowMap.needsUpdate = true;
    },
  };
}
