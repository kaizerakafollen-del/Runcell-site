/* =========================================================================
   film.js — первый экран главной: пробежка, снятая с улицы и с воздуха.

   Прокрутка страницы ведёт фильм:
     1) улица: зацикленное видео с бегуном;
     2) взлёт. По кнопке ▶ и всегда на телефоне это обычное видео поверх
        холста: оно идёт своим ходом, и рывкам взяться неоткуда. На
        компьютере при прокрутке — кадры assets/film/up/*.webp;
     3) кварталы сверху: на фото рисуются соты, маршрут и захват;
     4) весь город: днём или вечером, по теме сайта.
   Всё, кроме видео, — чистая функция прокрутки, поэтому назад фильм
   отматывается. Кадры рисуются, только пока страницу двигают.

   Соты, которые больше не меняются, лежат в готовом слое вместе с фото, и
   каждый кадр заново рисуются только те, что захватываются прямо сейчас.

   Разметка — _includes/run.html, тексты — _data/run.yml.
   ========================================================================= */

const FILM = '/assets/film/';
const FRAMES = 61;
const W = 1344, H = 756;                  // размер фотографий; соты считаются в этих точках

// Границы сцен в долях прокрутки.
const CUT = { up: 0.06, upEnd: 0.24, grid: 0.23, run: 0.29, runEnd: 0.86, city: 0.875 };

const R = 112;                            // радиус соты на фото кварталов
const METRES = 300 / (R * Math.sqrt(3));  // между центрами сот H3 9 около 300 м
const OFFSET = [28, -30];
// Маршрут по перекрёсткам фотографии: петля, которая возвращается к старту.
const ROUTE = [[397, 697], [397, 379], [670, 379], [670, 218], [942, 218], [942, 542], [670, 542], [670, 697], [397, 697]];
// Взлёт одним видео, 30 кадров/с: перебивка climb() и сдвиг камеры уже внутри.
const CLIMB = { wide: { file: 'up.mp4', time: 3.4 }, tall: { file: 'up-tall.mp4', time: 3 } };
const PLAY_TIME = 26000;                  // весь фильм по кнопке ▶, мс
const RUNNER_X = 0.69;                    // где бегун в кадре видео

const COLORS = { mine: '#CCFF40', rival: '#FF6B35', clan: '#12C7B5', route: '#1E90FF', relic: '#FFC531' };

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const span = (x, a, b) => clamp((x - a) / (b - a));
const ease = t => t * t * (3 - 2 * t);
const mix = (a, b, t) => a + (b - a) * t;

/* ---- Соты: осевые координаты, плоская вершина ----------------------------- */

const key = (q, r) => q + ',' + r;
const parse = k => k.split(',').map(Number);
const hexCenter = (q, r) => [1.5 * R * q + OFFSET[0], Math.sqrt(3) * R * (r + q / 2) + OFFSET[1]];
function hexAt(x, y) {
  const q = (x - OFFSET[0]) / (1.5 * R), r = (y - OFFSET[1]) / (Math.sqrt(3) * R) - q / 2, s = -q - r;
  let a = Math.round(q), b = Math.round(r), c = Math.round(s);
  const da = Math.abs(a - q), db = Math.abs(b - r), dc = Math.abs(c - s);
  if (da > db && da > dc) a = -b - c; else if (db > dc) b = -a - c;
  return key(a, b);
}
const CORNERS = [...Array(6)].map((_, n) => [Math.cos(n * Math.PI / 3), Math.sin(n * Math.PI / 3)]);

/* Маршрут: точка по доле пути и момент входа в каждую соту. */
function buildRoute() {
  const legs = ROUTE.slice(1).map((b, n) => ({ a: ROUTE[n], b, len: Math.hypot(b[0] - ROUTE[n][0], b[1] - ROUTE[n][1]) }));
  const length = legs.reduce((sum, leg) => sum + leg.len, 0);
  const at = u => {
    let left = clamp(u) * length;
    for (const { a, b, len } of legs) {
      if (left <= len) return [mix(a[0], b[0], left / len), mix(a[1], b[1], left / len)];
      left -= len;
    }
    return ROUTE[ROUTE.length - 1];
  };
  const entered = new Map(), dwell = new Map();
  for (let n = 0; n <= 1200; n++) {
    const k = hexAt(...at(n / 1200));
    if (!entered.has(k)) entered.set(k, n / 1200);
    dwell.set(k, (dwell.get(k) || 0) + 1);
  }
  for (const [k, n] of dwell) if (n < 20) entered.delete(k);   // короткий срез угла не считается
  return { at, length, entered };
}

/* Кому принадлежат соты до пробежки и по её ходу. */
function buildCells(entered) {
  const all = [];
  for (let q = -1; q <= 9; q++) for (let r = -6; r <= 9; r++) {
    const [x, y] = hexCenter(q, r);
    if (x > -R && x < W + R && y > -R && y < H + R) all.push(key(q, r));
  }
  const near = k => { const [q, r] = parse(k); return [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]].map(([a, b]) => key(q + a, r + b)); };
  const pick = (a, b) => [...entered.keys()].filter(k => entered.get(k) >= a && entered.get(k) < b);
  const around = keys => keys.flatMap(near).filter(k => all.includes(k) && !entered.has(k));
  const rivalPath = pick(0.27, 0.55);
  const rival = new Set([...rivalPath, ...around(rivalPath)]);
  const home = new Set(around(pick(0, 0.1)).filter(k => !rival.has(k)));
  const clan = [...new Set(around(pick(0.5, 1)))].filter(k => !rival.has(k) && !home.has(k));
  const relic = pick(0.72, 1)[0];
  return { all, rival, home, clan, relic };
}


/* ---- Рисование -------------------------------------------------------------- */

function hexPath(g, x, y, r) {
  g.beginPath();
  CORNERS.forEach(([a, b], n) => g[n ? 'lineTo' : 'moveTo'](x + a * r, y + b * r));
  g.closePath();
}

/* Сота поверх фото: умножение красит крыши и оставляет видимыми дома. */
function paintCell(g, x, y, color, t, flash) {
  const r = R * 0.975 * mix(0.35, 1, ease(t));
  hexPath(g, x, y, r);
  g.fillStyle = color;
  g.globalCompositeOperation = 'multiply'; g.globalAlpha = 0.86 * t; g.fill();
  g.globalCompositeOperation = 'source-over'; g.globalAlpha = 0.16 * t + 0.5 * flash; g.fill();
  // Стенки: контур, который расходится от центра кадра, как у высоких домов.
  g.strokeStyle = color; g.lineJoin = 'round';
  for (let n = 0; n < 7; n++) {
    const k = 1 + n * (0.006 + 0.01 * flash);
    hexPath(g, W / 2 + (x - W / 2) * k, H / 2 + (y - H / 2) * k, r * k);
    g.globalAlpha = t * (n ? 0.3 * (1 - n / 7) : 1);
    g.lineWidth = n ? 2 : 3.2;
    g.stroke();
  }
  g.globalAlpha = 1;
}

/* Слой размером с фото: в нём копится то, что уже не меняется. */
function makeLayer(scale) {
  const canvas = document.createElement('canvas');
  canvas.width = W * scale; canvas.height = H * scale;
  const g = canvas.getContext('2d');
  g.scale(scale, scale);
  return { canvas, g, state: null };
}

/* Соты к моменту u: готовые и те, что меняются в этом кадре. */
function cellsAt(route, cells, u) {
  const still = [], moving = [];
  let mine = 0;
  cells.all.forEach(k => {
    const at = route.entered.get(k);
    if (at !== undefined && u >= at) {
      mine++;
      const t = clamp((u - at) / 0.03);
      if (cells.rival.has(k) && t < 1) still.push([k, COLORS.rival]);
      if (t < 1) moving.push([k, COLORS.mine, t, Math.sin(t * Math.PI)]); else still.push([k, COLORS.mine]);
    } else if (cells.home.has(k)) still.push([k, COLORS.mine]);
    else if (cells.rival.has(k)) still.push([k, COLORS.rival]);
    else {
      const n = cells.clan.indexOf(k), t = n < 0 ? 0 : clamp((u - 0.5 - n * 0.02) / 0.04);
      if (t === 1) still.push([k, COLORS.clan]); else if (t > 0) moving.push([k, COLORS.clan, t, 0]);
    }
  });
  return { still, moving, mine };
}

function strokeGrid(g, cells, reach) {
  g.strokeStyle = '#fff'; g.lineWidth = 1.4;
  for (const k of cells.all) {
    const [x, y] = hexCenter(...parse(k)), t = reach(x, y);
    if (!t) continue;
    hexPath(g, x, y, R); g.globalAlpha = 0.5 * t; g.stroke();
  }
  g.globalAlpha = 1;
}

/* Захват меняет одну-две соты, поэтому слой обновляется только вокруг них. */
function bakeBlocks(layer, img, cells, still) {
  const { g } = layer, before = layer.state, now = new Map(still);
  const changed = before ? cells.all.filter(k => before.get(k) !== now.get(k)) : cells.all;
  if (!changed.length) return;
  layer.state = now;
  const near = R + 30;                    // стенки соты выходят за её контур
  const redraw = touches => {
    g.drawImage(img, 0, 0, W, H);
    strokeGrid(g, cells, () => 1);
    for (const [k, color] of still) {
      const [x, y] = hexCenter(...parse(k));
      if (touches(x, y)) paintCell(g, x, y, color, 1, 0);
    }
  };
  if (changed.length > 4) return redraw(() => true);
  for (const k of changed) {
    const [cx, cy] = hexCenter(...parse(k));
    g.save();
    g.beginPath(); g.rect(cx - near, cy - near, 2 * near, 2 * near); g.clip();
    redraw((x, y) => Math.abs(x - cx) < 2 * near && Math.abs(y - cy) < 2 * near);
    g.restore();
  }
}

function paintBlocks(g, layer, img, route, cells, p, thin) {
  const u = span(p, CUT.run, CUT.runEnd), grid = span(p, CUT.grid, CUT.run);
  const { still, moving, mine } = cellsAt(route, cells, u);
  bakeBlocks(layer, img, cells, still);
  // Сетка проявляется волной от старта, за ней — занятые соты.
  if (grid < 1) strokeGrid(g, cells, (x, y) => clamp(grid * 3 - Math.hypot(x - ROUTE[0][0], y - ROUTE[0][1]) / 620));
  g.globalAlpha = ease(clamp(grid * 3 - 1.4));
  if (g.globalAlpha) g.drawImage(layer.canvas, 0, 0, W, H);
  g.globalAlpha = 1;
  if (grid === 1) for (const [k, color, t, flash] of moving) if (t > 0) paintCell(g, ...hexCenter(...parse(k)), color, t, flash);

  if (grid < 0.6) return { km: 0, cells: 0 };

  if (cells.relic) {
    const taken = clamp((u - route.entered.get(cells.relic)) / 0.05), show = clamp((u - 0.58) / 0.05) * (1 - taken);
    if (show > 0) {
      const [x, y] = hexCenter(...parse(cells.relic));
      g.globalAlpha = show;
      const glow = g.createRadialGradient(x, y, 4, x, y, 80);
      glow.addColorStop(0, 'rgba(255,197,49,.75)'); glow.addColorStop(1, 'rgba(255,197,49,0)');
      g.fillStyle = glow; g.fillRect(x - 80, y - 80, 160, 160);
      hexPath(g, x, y, 25 + 30 * taken); g.fillStyle = COLORS.relic; g.fill();
      g.strokeStyle = '#fff'; g.lineWidth = 3; g.stroke();
      g.globalAlpha = 1;
    }
  }

  const [x, y] = route.at(u), passed = u * route.length;
  g.lineCap = g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(...ROUTE[0]);
  let sum = 0;
  for (let n = 1; n < ROUTE.length; n++) {
    sum += Math.hypot(ROUTE[n][0] - ROUTE[n - 1][0], ROUTE[n][1] - ROUTE[n - 1][1]);
    if (sum >= passed) break;
    g.lineTo(...ROUTE[n]);
  }
  g.lineTo(x, y);
  g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 9 * thin; g.stroke();
  g.strokeStyle = COLORS.route; g.lineWidth = 5.5 * thin; g.stroke();
  const dot = (r, color) => { g.beginPath(); g.arc(x, y, r * thin, 0, 7); g.fillStyle = color; g.fill(); };
  dot(30, 'rgba(30,144,255,.28)'); dot(14, '#fff'); dot(9.5, COLORS.route);
  return { km: passed * METRES / 1000, cells: mine };
}

/* Середину взлёта, где камера переворачивается, проходим быстрее. */
function climb(t) {
  return t < 0.48 ? mix(0, 0.4, t / 0.48) : t < 0.62 ? mix(0.4, 0.72, (t - 0.48) / 0.14) : mix(0.72, 1, (t - 0.62) / 0.38);
}

/* Весь город: та же сетка, уложенная на землю в перспективе фото. Высокие дома
   вырезаны в отдельную картинку и рисуются поверх, поэтому стоят на сотах. */
const VIEW = {
  light: { file: 'skyline-day.webp', towers: 'towers-day.webp', horizon: 246, focus: 1150, shore: x => Math.max(310, 285 + (x - 800) * 0.2, 372 - x * 0.27), blend: 'multiply', fill: 0.55, veil: 0.06 },
  dark: { file: 'skyline-dusk.webp', towers: 'towers-dusk.webp', horizon: 236, focus: 1150, shore: x => Math.max(292, 405 - x * 0.3), blend: 'overlay', fill: 0.62, veil: 0.12 },
};
function paintCity(g, layer, img, view, t) {
  // Проявившиеся соты остаются в слое; при отмотке назад он начинается заново.
  if (!layer.state || layer.state.view !== view || t < layer.state.t) {
    layer.state = { view, t, done: new Set() };
    layer.g.drawImage(img, 0, 0, W, H);
  }
  layer.state.t = t;
  const { done } = layer.state, moving = [];
  const size = 0.4, put = (x, z) => [W / 2 + view.focus * x / z, view.horizon + view.focus / z];
  const paint = (g, { q, r, x, z, show }) => {
    const noise = Math.abs(Math.sin(Math.round((q + r) / 3) * 12.9 + Math.round((r - q / 2) / 3) * 78.2) * 43758.5) % 1;
    const color = noise < 0.2 ? COLORS.rival : noise < 0.36 ? COLORS.clan : COLORS.mine;
    g.beginPath();
    CORNERS.forEach(([a, b], n) => g[n ? 'lineTo' : 'moveTo'](...put(x + a * size * 0.95, z + b * size * 0.95)));
    g.closePath();
    const far = clamp(1.2 - z / 14, 0, 1);
    g.lineJoin = 'round';
    g.fillStyle = g.strokeStyle = color;
    g.globalCompositeOperation = view.blend; g.globalAlpha = view.fill * show * far; g.fill();
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = view.veil * show * far; g.fill();
    g.globalAlpha = 0.9 * show * far; g.lineWidth = mix(0.7, 2.6, clamp(4 / z)); g.stroke();
    g.globalAlpha = 1;
  };
  for (let r = 20; r >= 2; r--) for (let q = -22; q <= 22; q++) {
    const x = 1.5 * size * q, z = Math.sqrt(3) * size * (r + (q & 1) / 2);
    const [sx, sy] = put(x, z);
    if (sy < view.shore(sx) || sx < -160 || sx > W + 160) continue;
    const show = ease(clamp(t * 2.6 - (Math.abs(q) * 0.05 + (r - 2) * 0.07)));
    const id = q + ',' + r;
    if (!show || done.has(id)) continue;
    const cell = { q, r, x, z, show };
    if (show === 1) { done.add(id); paint(layer.g, cell); } else moving.push(cell);
  }
  g.drawImage(layer.canvas, 0, 0, W, H);
  return () => moving.forEach(cell => paint(g, cell));
}


/* ---- Сцена -------------------------------------------------------------------- */

function start(section) {
  const $ = s => section.querySelector(s);
  const stage = $('.run-stage'), canvas = $('canvas'), video = $('video');
  const g = canvas.getContext('2d');
  const chapters = [...section.querySelectorAll('.run-chapter')];
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const touch = matchMedia('(max-width: 760px), (pointer: coarse)').matches && !calm.matches;
  section.classList.toggle('is-touch', touch);
  const number = new Intl.NumberFormat(document.documentElement.lang, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const route = buildRoute(), cells = buildCells(route.entered);
  const theme = () => document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
  const blocksLayer = makeLayer(1.5), cityLayer = makeLayer(1.5);
  let w = 0, h = 0, shown = -1, frame = 0, playing = 0;

  /* Картинки. Пока нужного кадра нет, рисуется ближайший загруженный. */
  const images = {};
  const load = file => images[file] || (images[file] = new Promise(done => {
    const img = new Image();
    img.onload = () => { images[file].img = img; done(); repaint(); };
    img.onerror = done;
    img.src = FILM + file;
  }));
  const ready = file => images[file] && images[file].img;
  const name = n => 'up/' + String(n + 1).padStart(2, '0') + '.webp';

  /* Кадры взлёта хранятся сжатыми. Раскодированы заранее, в стороне от
     страницы, только соседи текущего кадра и редкие опорные. */
  const files = [], bitmaps = new Map();
  let lastFrame = 0;
  const loadFrame = n => files[n] || (files[n] = fetch(FILM + name(n)).then(res => res.ok ? res.blob() : null).catch(() => null)
    .then(blob => { files[n].blob = blob; if (n % 8 === 0) return decode(n); }));
  function decode(n) {
    if (bitmaps.has(n) || !files[n] || !files[n].blob) return;
    bitmaps.set(n, null);
    return createImageBitmap(files[n].blob).then(bitmap => {
      if (!bitmaps.has(n)) return bitmap.close();
      bitmaps.set(n, bitmap);
      if (shown < CUT.upEnd + 0.02) repaint();
    }, () => { bitmaps.delete(n); files[n].blob = null; });
  }
  function upFrame(n) {
    const forward = n >= lastFrame ? 1 : -1;
    lastFrame = n;
    for (let d = -2; d <= 7; d++) decode(n + d * forward);
    let best = null, gap = FRAMES;
    for (const [m, bitmap] of bitmaps) {
      const d = Math.abs(m - n);
      if (bitmap && d < gap) { gap = d; best = bitmap; }
      if (d > 10 && m % 8) { bitmaps.delete(m); if (bitmap) bitmap.close(); }
    }
    return best;
  }

  /* Взлёт одним видео. На телефоне он начинается, когда прокрутка дошла до
     него, и дальше идёт сам; холст под ним сразу показывает кварталы. На
     компьютере видео идёт только по кнопке ▶.
     stage: street — ещё улица, flying — идёт видео, top — уже кварталы. */
  const flight = { stage: 'street', shown: false, timer: 0, loaded: false, broken: false, waiting: false };
  const film = innerHeight > innerWidth * 1.5 ? CLIMB.tall : CLIMB.wide;
  const climbVideo = document.createElement('video');
  climbVideo.className = 'run-climb';
  climbVideo.muted = climbVideo.playsInline = true;
  climbVideo.setAttribute('aria-hidden', 'true');
  climbVideo.tabIndex = -1;
  canvas.after(climbVideo);
  // Целиком и заранее: iPhone сам не загружает видео до запуска.
  const loadClimb = () => fetch(FILM + film.file).then(res => res.ok ? res.blob() : Promise.reject())
    .then(blob => { climbVideo.src = URL.createObjectURL(blob); climbVideo.load(); flight.loaded = true; })
    .catch(() => { flight.broken = true; });

  function fly(from) {
    flight.stage = 'flying';
    if (Math.abs(climbVideo.currentTime - from) > 0.05) climbVideo.currentTime = from;
    clearTimeout(flight.timer);
    flight.timer = setTimeout(() => { if (!flight.shown) { flight.broken = true; land(); } }, 1500);
    if (climbVideo.requestVideoFrameCallback) climbVideo.requestVideoFrameCallback(reveal);
    climbVideo.play().catch(() => { if (flight.stage === 'flying' && !flight.shown) { flight.broken = true; land(); } });
  }
  function land(stage = 'top') {
    clearTimeout(flight.timer);
    flight.stage = stage;
    flight.shown = false;
    section.classList.toggle('is-above', stage === 'top');
    if (stage === 'top') repaint();
    section.classList.remove('is-flying');
    climbVideo.pause();
    if (stage === 'street' && flight.loaded) climbVideo.currentTime = 0;
  }
  function reveal() {
    if (flight.stage !== 'flying' || flight.shown || climbVideo.paused) return;
    flight.shown = true;
    clearTimeout(flight.timer);
    section.classList.add('is-flying');
    pan();
    // Холст открываем, когда видео его уже закрыло.
    flight.timer = setTimeout(() => { section.classList.add('is-above'); repaint(); }, 300);
  }
  climbVideo.addEventListener('timeupdate', reveal);
  // Экран уже кадра: ведём его от бегуна к началу маршрута, как это делает холст.
  function pan() {
    if (!flight.shown || film === CLIMB.tall) return;
    const b = place(16, 9, mix(RUNNER_X, ROUTE[0][0] / W, ease(clamp(climbVideo.currentTime / film.time))), 0.5, 1);
    if (b.dw - w < 2) return;
    climbVideo.style.objectPosition = -b.x / (b.dw - w) * 100 + '% 50%';
    requestAnimationFrame(pan);
  }
  climbVideo.addEventListener('ended', () => { if (flight.stage === 'flying') land(); });

  function steer(p) {
    const inside = p >= CUT.up && p < CUT.upEnd, able = flight.loaded && !flight.broken;
    if (touch) {
      if (p < CUT.up - 0.004) { if (flight.stage !== 'street') land('street'); }
      else if (p >= CUT.up && flight.stage === 'street') { if (inside && able) fly(0); else if (!flight.waiting) land(); }
      // Человек уже прокрутил дальше — не задерживаем его видео.
      else if (flight.stage === 'flying' && !playing && p > CUT.run + 0.012) land();
    } else if (!playing || p < CUT.up || (flight.stage === 'top' && p >= CUT.upEnd)) {
      if (flight.stage !== 'street') land('street');
    } else if (inside && able && flight.stage === 'street') fly(span(p, CUT.up, CUT.upEnd) * film.time);
  }

  async function loadFilm() {
    if (!calm.matches) loadClimb();
    if (!touch) await loadFrame(0);
    load('blocks.webp').then(() => {
      // Первый слой готовим заранее, чтобы не рисовать его посреди взлёта.
      if (ready('blocks.webp')) bakeBlocks(blocksLayer, ready('blocks.webp'), cells, cellsAt(route, cells, 0).still);
    });
    // Сначала редкие кадры, потом промежуточные: перемотка работает сразу.
    for (const every of [8, 4, 2, 1]) {
      if (touch || calm.matches) break;
      const batch = [];
      for (let n = 0; n < FRAMES; n += every) if (!files[n]) batch.push(loadFrame(n));
      await Promise.all(batch);
    }
    load(VIEW[theme()].file);
    load(VIEW[theme()].towers);
  }

  /* Кадр «заполняет» экран; точка снимка (cx, cy) встаёт в точку экрана (ax, ay),
     насколько позволяют края. */
  function place(iw, ih, cx, cy, zoom, ax = 0.5, ay = 0.5) {
    const k = Math.max(w / iw, h / ih) * zoom, dw = iw * k, dh = ih * k;
    return { k, x: clamp(ax * w - cx * dw, w - dw, 0), y: clamp(ay * h - cy * dh, h - dh, 0), dw, dh };
  }
  function photo(img, cx, cy, zoom, alpha, ax, ay) {
    const b = place(img.width, img.height, cx, cy, zoom, ax, ay);
    g.globalAlpha = alpha;
    g.drawImage(img, b.x, b.y, b.dw, b.dh);
    g.globalAlpha = 1;
    return b;
  }
  function overlay(b, draw) {
    g.save();
    g.translate(b.x, b.y); g.scale(b.dw / W, b.dh / H);
    const result = draw();
    g.restore();
    return result;
  }

  function render(p) {
    const dpr = canvas.width / w;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const u = span(p, CUT.run, CUT.runEnd), [rx, ry] = route.at(u);
    let info = { km: 0, cells: 0 };

    const rise = span(p, CUT.up, CUT.upEnd);
    const top = ready('blocks.webp');
    const down = touch ? 1 : calm.matches ? span(p, 0.12, 0.16) : span(p, CUT.upEnd - 0.012, CUT.upEnd + 0.008);
    if (!touch && (down < 1 || !top)) {
      const img = upFrame(calm.matches ? 0 : Math.round(climb(rise) * (FRAMES - 1)));
      if (img) photo(img, mix(RUNNER_X, ROUTE[0][0] / W, ease(rise)), 0.5, 1, span(p, CUT.up - 0.025, CUT.up));
    }
    const city = span(p, CUT.city, CUT.city + 0.04);
    if (top && down > 0 && city < 1) {
      // Камера немного приближается к бегуну и ведёт его.
      const close = ease(span(p, CUT.run, CUT.run + 0.08)) * (1 - ease(span(p, CUT.runEnd - 0.08, CUT.runEnd)));
      const tall = w < h;
      const hold = tall ? 1 : close;
      const b = place(W, H, mix(0.5, rx / W, hold), mix(0.5, ry / H, close), 1 + (tall ? 0.4 : 0.22) * close,
        tall ? 0.5 : mix(0.5, 0.62, close), tall ? mix(0.5, 0.56, close) : 0.5);
      if (p < CUT.run) { g.globalAlpha = down; g.drawImage(top, b.x, b.y, b.dw, b.dh); g.globalAlpha = 1; }   // дальше фото уже в слое
      if (down === 1) info = overlay(b, () => paintBlocks(g, blocksLayer, top, route, cells, p, Math.min(1, 1.3 * W / b.dw)));
    }
    if (city > 0) {
      const view = VIEW[theme()], img = ready(view.file);
      load(view.file); load(view.towers);
      if (img) {
        const b = place(W, H, 0.5, 0.5, 1.08 - 0.08 * span(p, CUT.city, 1));
        g.save();
        g.globalAlpha = city;
        overlay(b, () => paintCity(g, cityLayer, img, view, span(p, CUT.city + 0.03, 0.985))());
        const towers = ready(view.towers);
        if (towers) { g.globalAlpha = city; g.drawImage(towers, b.x, b.y, b.dw, b.dh); g.globalAlpha = 1; }
        g.restore();
      }
      info = { km: route.length * METRES / 1000, cells: route.entered.size };
    }
    return info;
  }

  const progress = () => {
    const box = section.getBoundingClientRect();
    return clamp(-box.top / (box.height - stage.clientHeight));
  };

  const km = $('[data-km]'), count = $('[data-cells]');
  const write = (node, text) => { if (node.textContent !== text) node.textContent = text; };
  let info = { km: 0, cells: 0 };
  function paint(p) {
    steer(p);
    // Пока холста не видно, рисовать на нём нечего.
    const hidden = touch ? flight.stage === 'street' : flight.shown && p < CUT.upEnd;
    if (!hidden) info = render(p);
    write(km, number.format(info.km));
    write(count, String(info.cells));
    section.classList.toggle('is-running', p >= CUT.run - 0.02);
    section.classList.toggle('is-done', p > 0.89);
    chapters.forEach(ch => {
      const on = p >= +ch.dataset.from && p < +ch.dataset.to;
      ch.classList.toggle('is-on', on);
      if (ch.inert === on) ch.inert = !on;
    });
    // Видео играет, только пока оно видно.
    const live = (p < CUT.up || (flight.stage === 'flying' && !section.classList.contains('is-above'))) && !calm.matches && !document.hidden && section.getBoundingClientRect().bottom > 0;
    if (live && video.paused) video.play().catch(() => {});
    if (!live && !video.paused) video.pause();
  }

  let last = 0;
  function tick(now) {
    frame = 0;
    const dt = Math.min(now - last, 120);
    last = now;
    const target = progress();
    // Фильм догоняет прокрутку плавно, но не при «уменьшении движения».
    const next = shown < 0 || playing || calm.matches || Math.abs(target - shown) < 0.0004 ? target : mix(shown, target, 1 - Math.exp(-dt / 95));
    if (next !== shown) { shown = next; paint(shown); }
    if (shown !== target) schedule();
  }
  function schedule() { if (!frame) frame = requestAnimationFrame(tick); }
  function repaint() { if (shown < 0) return schedule(); paint(shown); }

  function resize() {
    const cw = canvas.clientWidth, ch = canvas.clientHeight, dpr = Math.min(devicePixelRatio || 1, 1.5);
    if (!cw || !ch) return;
    // Телефон шлёт resize, когда прячет адресную строку: кадр при этом тот же.
    if (cw === w && ch === h && canvas.width === Math.round(cw * dpr)) return;
    w = cw; h = ch;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    // Видео кадрируется так же, как кадры взлёта на холсте.
    const b = place(16, 9, RUNNER_X, 0.5, 1);
    video.style.objectPosition = (b.dw - w > 1 ? -b.x / (b.dw - w) * 100 : 50) + '% 50%';
    repaint();
  }

  addEventListener('scroll', schedule, { passive: true });
  document.addEventListener('visibilitychange', repaint);
  new ResizeObserver(resize).observe(canvas);
  new MutationObserver(repaint).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  resize();
  // Кадры взлёта ждут, пока загрузится сама страница.
  if (document.readyState === 'complete') loadFilm(); else addEventListener('load', loadFilm, { once: true });
  section.classList.add('is-ready');

  /* Кнопка ▶ прокручивает фильм сама. Любой жест человека её останавливает. */
  const play = $('.run-play');
  const stop = () => { cancelAnimationFrame(playing); playing = 0; flight.waiting = false; section.classList.remove('is-playing'); repaint(); };
  play.addEventListener('click', () => {
    if (playing) { stop(); return; }
    const top = section.getBoundingClientRect().top + scrollY;
    const length = section.offsetHeight - stage.clientHeight;
    if (calm.matches) { scrollTo({ top: top + length, behavior: 'instant' }); return; }
    let from = progress();
    if (from > 0.98) from = 0;
    section.classList.add('is-playing');
    // Взлёт ведёт видео: прокрутка идёт за ним. Если оно ещё грузится, ждём
    // на улице, но недолго.
    let p = from, before = performance.now(), wait = 2500;
    const run = now => {
      const dt = Math.min(now - before, 100);
      before = now;
      flight.waiting = !flight.loaded && !flight.broken && wait > 0;
      const climbing = p >= CUT.up && p < CUT.upEnd;
      if (climbing) steer(p);
      if (climbing && flight.waiting) wait -= dt;
      else if (climbing && flight.stage === 'flying') p = Math.max(p, mix(CUT.up, CUT.upEnd - 0.0005, clamp(climbVideo.currentTime / film.time)));
      else if (climbing && touch && flight.stage === 'top') p = CUT.upEnd;
      else p = Math.min(1, p + dt / PLAY_TIME);
      scrollTo({ top: top + length * p, behavior: 'instant' });
      if (p < 1) playing = requestAnimationFrame(run); else stop();
    };
    playing = requestAnimationFrame(run);
  });
  ['wheel', 'touchstart', 'keydown'].forEach(type => addEventListener(type, e => {
    if (playing && (type === 'wheel' || !play.contains(e.target))) stop();
  }, { passive: true }));
}

const section = document.querySelector('.run.is-live');
if (section) start(section);
