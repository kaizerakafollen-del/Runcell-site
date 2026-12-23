/* =========================================================================
   try.js — 3D-демо захвата сот на главной.

   Игра пошаговая: ход игрока, затем ход соперника. Таймеров нет, поэтому
   играть можно в любом темпе, с клавиатуры и с выключенной анимацией.

   Правила те же, что на сервере (runcell/internal/cells/cells.go):
     • свободная сота          → моя, сила 1;
     • своя                    → сила +1;
     • чужая с силой 2 и выше  → сила −1, владелец прежний;
     • чужая с силой 1         → моя, сила 1.

   three.js лежит в assets/vendor (сборка esbuild только из нужных классов)
   и загружается, когда блок подходит к экрану.
   ========================================================================= */

const RADIUS = 3;          // 37 сот: на телефоне в соту ещё удобно попасть
const MOVES = 16;
const RIVAL_RESTS = 4;    // соперник пропускает каждый 4-й ход, иначе у него не выиграть
const KM_PER_CELL = 0.3;   // между центрами соседних сот H3 9 около 300 м
const ME = 1, RIVAL = 2;
// Порядок соседей: осевые координаты для сот с плоской вершиной.
const KEYS = { KeyQ: [-1, 0], KeyW: [0, -1], KeyE: [1, -1], KeyA: [-1, 1], KeyS: [0, 1], KeyD: [1, 0] };
const DIRS = Object.values(KEYS);

const card = document.querySelector('.try-card');
if (card) start(card);


/* ---- Правила: без графики ------------------------------------------------ */

const id = (q, r) => q + ',' + r;
const distance = (a, b) =>
  (Math.abs(a.q - b.q) + Math.abs(a.r - b.r) + Math.abs(a.q + a.r - b.q - b.r)) / 2;

function createGame() {
  const cells = new Map();
  for (let q = -RADIUS; q <= RADIUS; q++) {
    for (let r = -RADIUS; r <= RADIUS; r++) {
      if (Math.abs(q + r) <= RADIUS) cells.set(id(q, r), { q, r, owner: 0, strength: 0 });
    }
  }
  const claim = (q, r, owner, strength) => Object.assign(cells.get(id(q, r)), { owner, strength });
  claim(-2, 2, ME, 2); claim(-3, 3, ME, 1); claim(-2, 3, ME, 1);
  claim(2, -2, RIVAL, 3); claim(3, -3, RIVAL, 1); claim(1, -1, RIVAL, 1);
  return { cells, me: cells.get(id(-2, 2)), rival: cells.get(id(2, -2)), left: MOVES, came: null };
}

const neighbours = (game, cell) =>
  DIRS.map(([q, r]) => game.cells.get(id(cell.q + q, cell.r + r))).filter(Boolean);

function pass(cell, who) {
  if (cell.owner === who) { cell.strength++; return 'reinforce'; }
  if (cell.owner && cell.strength >= 2) { cell.strength--; return 'weaken'; }
  const taken = cell.owner !== 0;
  cell.owner = who;
  cell.strength = 1;
  return taken ? 'take' : 'capture';
}

/* Соперник жадный: сначала слабые соты игрока, потом свободные. Назад без
   нужды не ходит. При равенстве идёт туда, где ближе игрок. */
function rivalMove(game) {
  const value = c =>
    (c.owner === ME ? (c.strength === 1 ? 5 : 1.5) : c.owner === 0 ? 3 : 0)
    - (c === game.came ? 1 : 0) - distance(c, game.me) * 0.1;
  const best = neighbours(game, game.rival)
    .filter(c => c !== game.me)
    .sort((a, b) => value(b) - value(a))[0];
  game.came = game.rival;
  game.rival = best;
  pass(best, RIVAL);
}

const count = (game, who) => [...game.cells.values()].filter(c => c.owner === who).length;


/* ---- Запуск ---------------------------------------------------------------- */

function start(card) {
  const text = JSON.parse(document.getElementById('try-text').textContent);
  const load = async () => {
    card.dataset.state = 'loading';
    try {
      const T = await import('/assets/vendor/three-0.188.0.min.js');
      run(card, text, T);
      card.dataset.state = 'ready';
    } catch (error) {
      // Нет WebGL или файл не загрузился: остаётся текст со ссылкой на приложение.
      card.dataset.state = 'failed';
      card.querySelector('.try-load').textContent = text.nogl;
      console.warn('try.js:', error);
    }
  };
  if (!('IntersectionObserver' in window)) { load(); return; }
  const near = new IntersectionObserver(entries => {
    if (!entries.some(e => e.isIntersecting)) return;
    near.disconnect();
    load();
  }, { rootMargin: '100px' });
  near.observe(card);
}

function run(card, text, T) {
  const $ = s => card.querySelector(s);
  const canvas = $('canvas'), status = $('.try-status'), end = $('.try-end');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const board = createBoard(canvas, T);
  let game, over;

  function showScore() {
    $('[data-me]').textContent = count(game, ME);
    $('[data-rival]').textContent = count(game, RIVAL);
    $('[data-left]').textContent = game.left;
  }

  function refresh() {
    showScore();
    board.update(game, over ? [] : neighbours(game, game.me).filter(c => c !== game.rival), calm.matches);
  }

  function reset() {
    game = createGame();
    over = false;
    end.hidden = true;
    status.textContent = text.s_start;
    refresh();
  }

  function step(cell) {
    if (over || !cell) return;
    if (cell === game.rival) { status.textContent = text.s_busy; return; }
    const what = pass(cell, ME);
    game.me = cell;
    status.textContent = text['s_' + what].replace('{n}', cell.strength);
    game.left--;
    if (game.left % RIVAL_RESTS) rivalMove(game);
    if (game.left === 0) finish();
    refresh();
  }

  function finish() {
    over = true;
    const a = count(game, ME), b = count(game, RIVAL);
    const km = (MOVES * KM_PER_CELL).toLocaleString(document.documentElement.lang, { maximumFractionDigits: 1 });
    $('[data-end-title]').textContent = a > b ? text.r_win : a < b ? text.r_lose : text.r_draw;
    $('[data-end-text]').textContent = text.r_text.replace('{a}', a).replace('{b}', b).replace('{km}', km);
    end.hidden = false;
    $('[data-end-title]').focus({ preventScroll: true });
  }

  /* Нажатие на дальнюю соту делает один шаг в её сторону. */
  function toward(target) {
    if (!target || target === game.me) return;
    if (distance(target, game.me) === 1) { step(target); return; }
    step(neighbours(game, game.me).filter(c => c !== game.rival)
      .sort((a, b) => distance(a, target) - distance(b, target))[0]);
  }

  canvas.addEventListener('click', e => { const c = board.pick(e); if (c) toward(game.cells.get(c)); });
  canvas.addEventListener('pointermove', e => {
    if (e.pointerType === 'mouse') canvas.style.cursor = !over && board.pick(e) ? 'pointer' : '';
  });
  canvas.addEventListener('keydown', e => {
    const dir = KEYS[e.code];
    if (!dir || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    step(game.cells.get(id(game.me.q + dir[0], game.me.r + dir[1])));
  });
  $('[data-again]').addEventListener('click', () => { reset(); canvas.focus({ preventScroll: true }); });
  reset();
}


/* ---- Сцена ------------------------------------------------------------------
   Кадры рисуются, только пока что-то движется: на неподвижном поле
   видеокарта не занята. */

function createBoard(canvas, T) {
  const SIZE = 1, GAP = 1.05;
  const COLORS = { 0: 0x2a3440, [ME]: 0xb4ec1c, [RIVAL]: 0xff6b35 };

  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.localClippingEnabled = true;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;

  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(28, 1, 0.1, 100);

  // Отражения: тёмная студия с несколькими цветными панелями света.
  const studio = new T.Scene();
  studio.background = new T.Color(0x10161e);
  const panel = (color, power, w, h, x, y, z) => {
    const m = new T.Mesh(new T.PlaneGeometry(w, h),
      new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(power), side: T.DoubleSide }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    studio.add(m);
  };
  panel(0xffffff, 5, 2, 7, -6, 4, 2);
  panel(0xd5e4f2, 2.4, 7, 3, 0, 7, -3);
  panel(0x5f86a8, 3.5, 4, 5, 7, 2, -2);
  const pmrem = new T.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(studio, 0.03).texture;
  pmrem.dispose();

  const sun = new T.DirectionalLight(0xffffff, 2.4);
  sun.position.set(-5, 10, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7 });
  sun.shadow.normalBias = 0.03;
  scene.add(sun);

  const hex = k => {
    const s = new T.Shape();
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3;
      s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * k, Math.sin(a) * k);
    }
    s.closePath();
    return s;
  };
  const prism = (k, depth, bevel) => {
    const g = new T.ExtrudeGeometry(hex(k - bevel), { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3 });
    g.rotateX(-Math.PI / 2);
    g.translate(0, -depth - bevel, 0);  // верх призмы на нуле
    return g;
  };

  // Плита под полем прячет низ призм.
  const base = new T.Mesh(prism(7.1, 0.35, 0.12), new T.MeshStandardMaterial({ color: 0x0d131b, metalness: 0.6, roughness: 0.35 }));
  base.rotation.y = Math.PI / 6;
  base.receiveShadow = true;
  scene.add(base);

  // Повторяемый «случай»: город одинаковый при каждой загрузке.
  let seed = 11;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  const cellGeometry = prism(SIZE * 0.96, 2.4, 0.07);
  const houseGeometry = new T.BoxGeometry(1, 1, 1);
  houseGeometry.translate(0, 0.5, 0);
  const treeGeometry = new T.ConeGeometry(0.11, 0.3, 6);
  treeGeometry.translate(0, 0.15, 0);
  // Рамка вокруг сот, куда можно пойти.
  const rimShape = hex(SIZE * 0.93);
  rimShape.holes.push(hex(SIZE * 0.84));
  const rim = new T.ExtrudeGeometry(rimShape, { depth: 0.02, bevelEnabled: false });
  rim.rotateX(-Math.PI / 2);
  const rimMaterial = new T.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  // Низ призм ниже плиты не рисуем, иначе он торчит из-под её края.
  const ground = [new T.Plane(new T.Vector3(0, 1, 0), 0)];
  const treeMaterial = new T.MeshStandardMaterial({ color: 0x3f8f6a, roughness: 0.8 });
  const numbers = new Map();

  function numberMaterial(n) {
    if (!numbers.has(n)) {
      const c = document.createElement('canvas');
      c.width = c.height = 96;
      const g = c.getContext('2d');
      g.fillStyle = 'rgba(8,12,18,.85)';
      g.beginPath(); g.arc(48, 48, 40, 0, 7); g.fill();
      g.fillStyle = '#fff';
      g.font = '600 52px system-ui, sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(n, 48, 52);
      const map = new T.CanvasTexture(c);
      map.colorSpace = T.SRGBColorSpace;
      numbers.set(n, new T.SpriteMaterial({ map, depthTest: false, toneMapped: false }));
    }
    return numbers.get(n);
  }

  const tiles = new Map();
  const tops = [];
  for (const cell of createGame().cells.values()) {
    const group = new T.Group();
    group.position.set(1.5 * SIZE * GAP * cell.q, 0.1, Math.sqrt(3) * SIZE * GAP * (cell.r + cell.q / 2));
    const material = new T.MeshStandardMaterial({ color: COLORS[0], metalness: 0.35, roughness: 0.3, clippingPlanes: ground });
    const top = new T.Mesh(cellGeometry, material);
    top.castShadow = top.receiveShadow = true;
    top.userData.id = id(cell.q, cell.r);
    group.add(top);
    tops.push(top);

    const houses = new T.MeshStandardMaterial({ color: 0x566677, metalness: 0.2, roughness: 0.55 });
    const park = random() < 0.22;
    for (let i = 0; i < 6; i++) {
      // Дома стоят кольцом: середина соты свободна для фишки.
      const angle = (i + 0.5) * Math.PI / 3 + (random() - 0.5) * 0.35;
      const far = 0.56 + random() * 0.08;
      const b = new T.Mesh(park ? treeGeometry : houseGeometry, park ? treeMaterial : houses);
      b.position.set(Math.cos(angle) * far, 0, Math.sin(angle) * far);
      if (park) b.scale.setScalar(0.8 + random() * 0.5);
      else { b.scale.set(0.2 + random() * 0.12, 0.16 + random() * random() * 0.85, 0.24 + random() * 0.16); b.rotation.y = -angle; }
      b.castShadow = true;
      group.add(b);
    }

    const ring = new T.Mesh(rim, rimMaterial);
    ring.visible = false;
    group.add(ring);

    const label = new T.Sprite(numberMaterial(1));
    label.scale.setScalar(0.5);
    label.position.y = 0.42;
    label.visible = false;
    group.add(label);

    scene.add(group);
    tiles.set(top.userData.id, { group, material, houses, ring, label, y: 0.1, color: new T.Color(COLORS[0]), houseColor: new T.Color(0x566677) });
  }

  function pawn(color, glow) {
    const g = new T.Group();
    const m = new T.MeshStandardMaterial({ color, emissive: glow, emissiveIntensity: 0.55, roughness: 0.25, metalness: 0.1 });
    const body = new T.Mesh(new T.ConeGeometry(0.25, 0.7, 24), m);
    body.position.y = 0.35;
    const head = new T.Mesh(new T.SphereGeometry(0.19, 24, 16), m);
    head.position.y = 0.76;
    body.castShadow = head.castShadow = true;
    g.add(body, head);
    scene.add(g);
    return { group: g, from: new T.Vector3(), to: new T.Vector3() };
  }
  const me = pawn(0x2f9bff, 0x0a63d8), rival = pawn(0xffd9c7, 0xff4a10);

  /* ---- Движение ---- */
  const MOVE_MS = 420;
  let startedAt = 0, frame = 0, placed = false;

  const place = (p, t) => {
    p.group.position.copy(p.from).lerp(p.to, t);
    p.group.position.y += Math.sin(t * Math.PI) * 0.7;
  };

  function draw(now) {
    frame = 0;
    const t = startedAt ? Math.min(1, Math.max(0, (now - startedAt) / MOVE_MS)) : 1;
    const ease = 1 - Math.pow(1 - t, 3);
    for (const tile of tiles.values()) {
      tile.group.position.y = tile.y0 + (tile.y - tile.y0) * ease;
      tile.material.color.copy(tile.c0).lerp(tile.color, ease);
      tile.houses.color.copy(tile.h0).lerp(tile.houseColor, ease);
    }
    place(me, ease);
    place(rival, ease);
    renderer.render(scene, camera);
    if (t < 1) frame = requestAnimationFrame(draw);
  }
  const redraw = () => { if (!frame) frame = requestAnimationFrame(draw); };

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Поле целиком помещается и по ширине, и по высоте.
    const far = Math.max(22.6, 26.5 / camera.aspect);
    camera.position.set(0, far * 0.8, far * 0.62);
    camera.lookAt(0, 0, 1.35);
    camera.updateProjectionMatrix();
    redraw();
  }
  new ResizeObserver(resize).observe(canvas);

  const ray = new T.Raycaster(), point = new T.Vector2();

  return {
    pick(event) {
      const box = canvas.getBoundingClientRect();
      point.set((event.clientX - box.left) / box.width * 2 - 1, 1 - (event.clientY - box.top) / box.height * 2);
      ray.setFromCamera(point, camera);
      const hit = ray.intersectObjects(tops, false)[0];
      return hit ? hit.object.userData.id : null;
    },
    update(game, open, instant) {
      for (const [key, cell] of game.cells) {
        const tile = tiles.get(key);
        tile.y0 = tile.group.position.y;
        tile.c0 = tile.material.color.clone();
        tile.h0 = tile.houses.color.clone();
        // Высота — сила соты; выше пяти не растём, чтобы не закрыть соседей.
        tile.y = 0.1 + Math.min(cell.strength, 5) * 0.2;
        tile.color.set(COLORS[cell.owner]);
        tile.houseColor.set(cell.owner === ME ? 0xe2ff8f : cell.owner === RIVAL ? 0xffa27d : 0x566677);
        tile.ring.visible = open.includes(cell);
        tile.label.visible = cell.owner !== 0 && cell !== game.me && cell !== game.rival;
        if (cell.owner) tile.label.material = numberMaterial(cell.strength);
      }
      for (const [p, cell] of [[me, game.me], [rival, game.rival]]) {
        const tile = tiles.get(id(cell.q, cell.r));
        p.to.set(tile.group.position.x, tile.y, tile.group.position.z);
        p.from.copy(placed ? p.group.position : p.to);
      }
      startedAt = instant || !placed ? 0 : performance.now();
      placed = true;
      redraw();
    },
  };
}
