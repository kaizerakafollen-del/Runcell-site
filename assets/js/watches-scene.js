/* =========================================================================
   watches-scene.js — 3D-модели часов для блока «Синхронизация».

   Модели условные: корпус, кнопки и ремешок собраны здесь же из простых
   форм, без логотипов и чужих файлов. Экран приложения Runcell показан
   только на Apple Watch: на остальных часах приложения Runcell нет, там
   обычный экран тренировки.

   Единица — около 47 мм (диаметр круглых часов). Циферблат смотрит на +z.
   ========================================================================= */
import * as T from '/assets/vendor/three-0.180.0.min.js';

const TAU = Math.PI * 2;
const span = (v, a, b) => Math.min(1, Math.max(0, (v - a) / (b - a)));
const ease = t => t * t * (3 - 2 * t);

/* ---- Формы ------------------------------------------------------------------ */
/** Контур: n = 2 — эллипс, больше — квадрат со скруглением. */
const outline = (a, b = a, n = 2) => t => {
  const c = Math.cos(t), s = Math.sin(t), r = (Math.abs(c / a) ** n + Math.abs(s / b) ** n) ** (-1 / n);
  return [c * r, s * r];
};
/** Профиль [отступ от края, высота] со скруглёнными углами. */
function soft(points, r) {
  const out = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const [a, b, c] = [points[i - 1], points[i], points[i + 1]].map(p => new T.Vector2(...p));
    const cut = Math.min(r, a.distanceTo(b) / 2.1, b.distanceTo(c) / 2.1);
    const s = a.clone().sub(b).setLength(cut).add(b), e = c.clone().sub(b).setLength(cut).add(b);
    for (let k = 0; k <= 5; k++) { const t = k / 5, u = 1 - t; out.push([u * u * s.x + 2 * u * t * b.x + t * t * e.x, u * u * s.y + 2 * u * t * b.y + t * t * e.y]); }
  }
  return [...out, points.at(-1)];
}
/** Тело: контур, протянутый по профилю. Последняя точка с отступом Infinity — центр. */
function loft(shape, profile, seg = 96) {
  const position = [], uv = [], index = [], [w] = shape(0), [, h] = shape(Math.PI / 2);
  profile.forEach(([inset, z]) => {
    for (let n = 0; n < seg; n++) {
      const [x, y] = shape(n / seg * TAU), l = Math.hypot(x, y), k = Math.max(0, 1 - inset / l);
      position.push(x * k, y * k, z); uv.push(x * k / w / 2 + 0.5, y * k / h / 2 + 0.5);
    }
  });
  for (let r = 0; r < profile.length - 1; r++) for (let n = 0; n < seg; n++) {
    const a = r * seg + n, b = r * seg + (n + 1) % seg, c = a + seg, d = b + seg;
    index.push(a, b, d, a, d, c);
  }
  return build(position, uv, index);
}
function build(position, uv, index) {
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setIndex(index); g.computeVertexNormals();
  return g;
}
/** Ремешок: сечение, протянутое вокруг запястья. from и to — доли круга, 0 — под корпусом. */
const WRIST = { y: 0.74, z: 0.6 };
function band(from, to, width, thick, taper = 0.8) {
  const N = Math.ceil(120 * (to - from)) + 2, M = 28, position = [], uv = [], index = [];
  const closed = to - from < 0.2;                     // пряжка и петля: торцы закрыты
  const ring = (t, squeeze) => {
    const a = t * TAU, cy = Math.sin(a) * WRIST.y, cz = Math.cos(a) * WRIST.z - WRIST.z;
    let ny = Math.sin(a) / WRIST.y, nz = Math.cos(a) / WRIST.z; const l = Math.hypot(ny, nz); ny /= l; nz /= l;
    const back = Math.sin(a / 2) ** 1.5, w = width * (1 - (1 - taper) * back) / 2 * squeeze;
    for (let m = 0; m < M; m++) {
      const q = m / M * TAU, c = Math.cos(q), s = Math.sin(q);
      const x = Math.sign(c) * Math.abs(c) ** 0.22 * w, k = Math.sign(s) * Math.abs(s) ** 0.5 * thick / 2 * squeeze;
      position.push(x, cy + ny * k, cz + nz * k); uv.push(x / w / 2 + 0.5, t * 4);
    }
  };
  if (closed) ring(from, 0.001);
  for (let n = 0; n <= N; n++) ring(from + (to - from) * n / N, 1);
  if (closed) ring(to, 0.001);
  for (let r = 0; r < position.length / 3 / M - 1; r++) for (let m = 0; m < M; m++) {
    const a = r * M + m, b = r * M + (m + 1) % M;
    index.push(a, a + M, b, b, a + M, b + M);
  }
  return build(position, uv, index);
}

/* ---- Рисунки: ремешки и экраны ------------------------------------------------- */
function picture(w, h, paint) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  paint(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
const STRAPS = {
  // Отверстия: ряды в шахматном порядке.
  holes: (g, w, h) => { for (let y = 0; y < 8; y++) for (let x = 0; x < (y % 2 ? 2 : 3); x++) pill(g, w * (y % 2 ? 0.36 + x * 0.28 : 0.22 + x * 0.28), h * (y + 0.5) / 8, 15, 30); },
  // Одна строка отверстий, как у спортивного ремешка.
  single: (g, w, h) => { for (let y = 0; y < 6; y++) pill(g, w / 2, h * (y + 0.5) / 6, 17, 17); },
  weave: (g, w, h) => { for (let y = 0; y < h; y += 8) for (let x = 0; x < w; x += 8) { g.fillStyle = (x + y) / 8 % 2 ? 'rgba(0,0,0,.2)' : 'rgba(255,255,255,.25)'; g.fillRect(x, y, 7, 7); } g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(0, 0, w * 0.09, h); g.fillRect(w * 0.91, 0, w * 0.09, h); },
  slots: (g, w, h) => { for (let y = 0; y < 6; y++) { pill(g, w * 0.31, h * (y + 0.5) / 6, 46, 14); pill(g, w * 0.69, h * (y + 0.5) / 6, 46, 14); } },
  ribs: (g, w, h) => { for (let y = 0; y < 16; y++) { const v = g.createLinearGradient(0, h * y / 16, 0, h * (y + 1) / 16); v.addColorStop(0, 'rgba(0,0,0,.42)'); v.addColorStop(0.35, 'rgba(255,255,255,.12)'); v.addColorStop(1, 'rgba(0,0,0,.05)'); g.fillStyle = v; g.fillRect(w * 0.12, h * y / 16, w * 0.76, h / 16); } },
  lines: (g, w, h) => { for (const x of [0.2, 0.35, 0.5, 0.65, 0.8]) { g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(w * x - 7, 0, 10, h); g.fillStyle = 'rgba(255,255,255,.2)'; g.fillRect(w * x + 3, 0, 4, h); } },
};
function pill(g, x, y, rx, ry) {
  g.fillStyle = 'rgba(255,255,255,.3)'; g.beginPath(); g.ellipse(x, y + 3, rx + 2, ry + 2, 0, 0, TAU); g.fill();
  g.fillStyle = 'rgba(0,0,0,.78)'; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, TAU); g.fill();
}
const strapTexture = (kind, color) => {
  const t = picture(256, 512, (g, w, h) => { g.fillStyle = color; g.fillRect(0, 0, w, h); STRAPS[kind](g, w, h); });
  t.wrapT = T.RepeatWrapping;
  return t;
};

const FONT = 'Inter, system-ui, sans-serif';
const write = (g, text, x, y, size, color, weight = 700, align = 'center') => { g.font = `${weight} ${size}px ${FONT}`; g.textAlign = align; g.fillStyle = color; g.fillText(text, x, y); };
const arc = (g, r, from, to, width, color) => { g.lineWidth = width; g.lineCap = 'round'; g.strokeStyle = color; g.beginPath(); g.arc(256, 256, r, (from - 0.25) * TAU, (to - 0.25) * TAU); g.stroke(); };
const heart = (g, x, y, s, color) => { g.fillStyle = color; g.beginPath(); g.moveTo(x, y + s); g.bezierCurveTo(x - s * 1.7, y - s * 0.1, x - s * 0.8, y - s * 1.2, x, y - s * 0.4); g.bezierCurveTo(x + s * 0.8, y - s * 1.2, x + s * 1.7, y - s * 0.1, x, y + s); g.fill(); };
const SCREENS = {
  // Экран тренировки приложения Runcell на Apple Watch (RunAppWatch/Views/WorkoutView.swift).
  runcell: (g, S) => {
    write(g, '12:45', 430, 74, 34, '#fff', 500, 'right');
    write(g, '28:14', 256, 160, 88, '#33D65C', 800);
    const cell = (x, y, label, value) => { write(g, label, x, y, 27, '#9AA3AE', 600); write(g, value, x, y + 48, 46, '#fff'); };
    cell(142, 214, S.km, '5.42'); cell(370, 214, 'BPM', '148');
    cell(142, 304, S.pace, '5:12'); cell(370, 304, S.kcal, '386');
    for (const [x, c] of [[56, '#E5BE05'], [270, '#E3363F']]) { g.fillStyle = c; g.beginPath(); g.roundRect(x, 384, 186, 82, 41); g.fill(); }
    g.fillStyle = '#fff'; g.fillRect(135, 407, 10, 36); g.fillRect(153, 407, 10, 36); g.beginPath(); g.roundRect(346, 408, 34, 34, 6); g.fill();
  },
  rows: (g, S) => {
    write(g, '5.42', 256, 150, 92, '#fff', 800); write(g, S.km, 256, 72, 26, '#8C97A4', 600);
    g.fillStyle = '#2C343E'; g.fillRect(56, 180, 400, 3); g.fillRect(56, 330, 400, 3); g.fillRect(255, 180, 3, 150);
    write(g, '5:12', 154, 262, 62, '#fff'); write(g, S.pace, 154, 304, 24, '#8C97A4', 600);
    write(g, '148', 358, 262, 62, '#fff'); heart(g, 358, 298, 13, '#FF4D5E');
    write(g, '28:14', 256, 402, 66, '#4FD8E8', 800);
    arc(g, 240, 0.8, 0.93, 14, '#FF9F2E'); arc(g, 240, 0.67, 0.78, 14, '#46C864'); arc(g, 240, 0.07, 0.2, 14, '#E5484D');
  },
  stack: (g, S) => {
    const line = (y, value, label, color) => { write(g, value, 236, y, 78, color, 800); write(g, label, 330, y - 4, 26, '#93A0AD', 600, 'left'); };
    line(146, '28:14', '', '#fff'); line(246, '5.42', S.km, '#FF6A3D'); line(346, '5:12', S.pace, '#fff'); 
    heart(g, 190, 408, 15, '#FF4D5E'); write(g, '148', 264, 424, 50, '#fff');
    g.fillStyle = '#2B323B'; for (const y of [168, 268, 368]) g.fillRect(86, y, 340, 3);
  },
  map: (g, S) => {
    g.strokeStyle = '#243240'; g.lineWidth = 9; for (const [a, b, c, d] of [[20, 190, 500, 90], [40, 330, 480, 240], [150, 20, 240, 500], [330, 20, 400, 480]]) { g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke(); }
    g.strokeStyle = '#FFC83D'; g.lineWidth = 13; g.lineJoin = g.lineCap = 'round'; g.beginPath(); [[106, 330], [170, 310], [160, 180], [250, 156], [280, 238], [372, 214]].forEach((p, n) => g[n ? 'lineTo' : 'moveTo'](...p)); g.stroke();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(372, 214, 17, 0, TAU); g.fill(); g.fillStyle = '#1C8DFF'; g.beginPath(); g.arc(372, 214, 11, 0, TAU); g.fill();
    g.fillStyle = 'rgba(4,6,9,.86)'; g.fillRect(0, 330, 512, 182); write(g, '5.42 ' + S.km, 256, 392, 54, '#fff', 800); write(g, '28:14', 256, 446, 40, '#FFC83D');
  },
  dial: (g, S) => {
    for (const [n, c] of ['#4C8DFF', '#35C7A5', '#8BD450', '#FFC02E', '#FF4D5E'].entries()) arc(g, 226, 0.64 + n * 0.148, 0.64 + n * 0.148 + 0.11, 20, n === 3 ? c : c + '66');
    heart(g, 256, 112, 20, '#FF4D5E'); write(g, '148', 256, 262, 142, '#fff', 800);
    write(g, '5.42 ' + S.km, 256, 332, 42, '#fff', 600); write(g, '28:14', 256, 390, 42, '#9AA6B2', 600);
  },
  rings: (g, S) => {
    arc(g, 232, 0, 0.72, 20, '#FF8A3D'); arc(g, 232, 0.76, 0.96, 20, '#3A2A20');
    write(g, S.run, 256, 116, 34, '#FF8A3D'); write(g, '5.42', 256, 246, 128, '#fff', 800); write(g, S.km, 256, 288, 30, '#94A0AD', 600);
    write(g, '5:12', 170, 368, 48, '#fff'); write(g, '148', 338, 368, 48, '#fff'); write(g, S.pace, 170, 402, 22, '#94A0AD', 600); heart(g, 338, 396, 12, '#FF4D5E');
  },
};

/* ---- Модели ---------------------------------------------------------------------- */
/* buttons: [угол от «3 часов» в градусах, вид, цвет]. */
const MODELS = {
  apple: { box: [0.45, 0.545, 4.4], depth: 0.25, rim: 0.045, metal: '#C9CDD1', rough: 0.28, strap: 'single', color: '#C5F53C', width: 0.66, screen: 'runcell', flush: true, side: true },
  garmin: { box: [0.5, 0.5, 2], depth: 0.25, rim: 0.085, metal: '#3D454D', rough: 0.55, plastic: true, ring: '#8E98A1', strap: 'holes', color: '#2FA9B8', width: 0.47, screen: 'rows', lugs: true, buttons: [[28, 'round', '#AEB6BD'], [-28, 'round', '#AEB6BD'], [152, 'round', '#AEB6BD'], [180, 'round', '#AEB6BD'], [208, 'round', '#AEB6BD']] },
  coros: { box: [0.46, 0.46, 2], depth: 0.24, rim: 0.055, metal: '#E9ECEE', rough: 0.45, plastic: true, ring: '#F4F6F7', strap: 'weave', color: '#DDE2E5', width: 0.47, screen: 'stack', lugs: true, buttons: [[27, 'crown', '#B9C0C6'], [-27, 'round', '#D5DADD']] },
  suunto: { box: [0.51, 0.51, 2], depth: 0.27, rim: 0.075, metal: '#AEB4B9', rough: 0.24, ring: '#4A525A', strap: 'slots', color: '#58636E', width: 0.5, screen: 'map', lugs: true, buttons: [[0, 'crown', '#C6CBCF'], [30, 'bar', '#B4BABF'], [-30, 'bar', '#B4BABF']] },
  polar: { box: [0.49, 0.49, 2], depth: 0.24, rim: 0.05, metal: '#D9B9A0', rough: 0.25, ring: '#E6CDB9', strap: 'ribs', color: '#EDE3D6', width: 0.47, screen: 'dial', lugs: true, buttons: [[30, 'bar', '#D9B9A0'], [0, 'bar', '#E2283A'], [-30, 'bar', '#D9B9A0'], [155, 'bar', '#D9B9A0'], [205, 'bar', '#D9B9A0']] },
  samsung: { box: [0.505, 0.505, 3.6], depth: 0.22, rim: 0.1, metal: '#A9A59E', rough: 0.34, raised: 0.43, strap: 'lines', color: '#F0702A', width: 0.56, screen: 'rings', buttons: [[24, 'round', '#BDB9B2'], [0, 'bar', '#FF7A2F'], [-24, 'round', '#BDB9B2']] },
};

function makeWatch(spec, words, keep) {
  const watch = new T.Group(), [a, b, n] = spec.box, shape = outline(a, b, n), d = spec.depth;
  const metal = (color, rough = spec.rough, plastic = spec.plastic) => keep(new T.MeshStandardMaterial({ color, roughness: rough, metalness: plastic ? 0.05 : 0.95 }));
  const add = (g, m, parent = watch) => { const mesh = new T.Mesh(keep(g), m); parent.add(mesh); return mesh; };
  const top = 0.06, low = top - d, body = metal(spec.metal);

  // Корпус: дно, бок с фаской, верхний край.
  add(loft(shape, soft([[9, low], [0.09, low], [0.012, low + 0.06], [0, top - 0.07], [spec.flush ? 0.035 : 0.02, top], [9, top]], 0.05)), body);
  let face = shape, z = top, rim = spec.rim;
  if (spec.raised) {                                         // круглый подъём на квадратном корпусе
    face = outline(spec.raised); z = top + 0.045;
    add(loft(face, soft([[-0.03, top - 0.01], [-0.005, z], [9, z]], 0.02)), body);
    rim = 0.03;
  }
  if (spec.ring) add(loft(face, soft([[0.004, z - 0.02], [0.012, z + 0.022], [rim, z + 0.016], [rim + 0.01, z - 0.01]], 0.012)), metal(spec.ring, 0.3, false));

  // Стекло с экраном: чуть выпуклое, отражает свет.
  const screen = keep(picture(512, 512, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); SCREENS[spec.screen](g, words); }));
  const glassInset = spec.ring ? rim : rim * 0.55, edge = face(0)[0] - glassInset, tall = face(Math.PI / 2)[1] - glassInset;
  const lens = [[0, z - 0.01], [0.006, z + 0.012], [0.03, z + 0.024], [edge * 0.5, z + 0.03], [9, z + 0.032]];
  const glass = add(loft(outline(edge, tall, spec.raised ? 2 : n), lens), keep(new T.MeshStandardMaterial({ color: '#050608', roughness: 0.12, metalness: 0, emissive: '#ffffff', emissiveMap: screen, emissiveIntensity: 1 })));
  glass.material.emissiveMap.repeat.set(1.1, 1.1); glass.material.emissiveMap.offset.set(-0.05, -0.05);

  // Датчик снизу.
  add(loft(outline(0.27), soft([[0, low + 0.01], [0.01, low - 0.03], [9, low - 0.04]], 0.02).reverse()), keep(new T.MeshStandardMaterial({ color: '#0B0E12', roughness: 0.15, metalness: 0.1 })));

  // Кнопки и колёсико.
  const knob = (angle, kind, color) => {
    const t = angle * Math.PI / 180, [x, y] = shape(t), part = new T.Group(), square = n > 2;
    const flat = { round: outline(0.042), bar: outline(0.032, 0.07, 3), crown: q => { const r = 0.068 + 0.004 * Math.sign(Math.sin(q * 26)); return [Math.cos(q) * r, Math.sin(q) * r]; }, slim: outline(0.03, 0.11, 4), dial: q => { const r = 0.075 + 0.0035 * Math.sign(Math.sin(q * 30)); return [Math.cos(q) * r, Math.sin(q) * r]; } }[kind];
    const out = { round: 0.055, bar: 0.045, crown: 0.075, slim: 0.012, dial: 0.05 }[kind];
    add(loft(flat, soft([[0, -0.06], [0, out], [9, out + 0.004]], 0.014), kind === 'crown' || kind === 'dial' ? 208 : 40), metal(color, 0.3, false), part);
    const holder = new T.Group();
    part.rotation.y = Math.PI / 2;                           // ось кнопки — наружу
    holder.add(part); holder.position.set(x, y, top - d * 0.5); holder.rotation.z = square ? 0 : t;
    watch.add(holder);
  };
  spec.buttons?.forEach(k => knob(...k));
  if (spec.side) { knob(27, 'dial', '#D4D8DB'); knob(-24, 'slim', '#BFC4C8'); }

  // Проушины круглых часов.
  if (spec.lugs) for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const lug = add(loft(outline(0.036, 0.13, 4), soft([[9, -0.05], [0, -0.05], [0, 0.05], [9, 0.05]], 0.03), 48), body);
    lug.position.set(sx * (spec.width / 2 + 0.02), sy * (b - 0.03), top - 0.16); lug.rotation.x = -sy * 0.62;
  }

  // Ремешок, пряжка и петля.
  const start = (spec.flush ? b * 0.9 : b * 0.86) / WRIST.y, from = Math.asin(Math.min(0.95, start)) / TAU;
  const strap = keep(new T.MeshStandardMaterial({ map: keep(strapTexture(spec.strap, spec.color)), roughness: spec.strap === 'weave' ? 0.95 : 0.62, metalness: 0, side: T.DoubleSide }));
  const loop = new T.Group(); loop.position.z = spec.flush || spec.raised ? low + 0.13 : low + 0.12; watch.add(loop);
  add(band(from, 1 - from, spec.width, 0.062), strap, loop);
  const plain = keep(new T.MeshStandardMaterial({ color: spec.color, roughness: 0.6 }));
  add(band(0.57, 0.6, spec.width * 1.12, 0.12), plain, loop);
  add(band(0.5, 0.52, spec.width * 1.18, 0.12), metal(spec.plastic ? '#9AA2A9' : spec.metal, 0.3, false), loop);

  watch.children.forEach(o => { o.position.z += 0.45; });    // вращаем вокруг середины, а не вокруг экрана
  return watch;
}

/* ---- Сцена -------------------------------------------------------------------------- */
export function createScene(canvas, names, words) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.toneMapping = T.NeutralToneMapping;
  const trash = [], keep = thing => { trash.push(thing); return thing; };
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(24, 1, 0.1, 40);

  // Студийный свет: мягкие панели отражаются в металле и стекле.
  const pmrem = new T.PMREMGenerator(renderer);
  const studio = (room, power) => {
    const box = new T.Scene(), panel = (color, k, w, h, ...at) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(k * power), side: T.DoubleSide })); m.position.set(...at); m.lookAt(0, 0, 0); box.add(m); };
    box.background = new T.Color(room);
    panel('#ffffff', 9, 5, 3, -2, 6, 3); panel('#ffffff', 5, 1.6, 7, -6, 0.5, 2.5); panel('#dfeaff', 6, 1.4, 7, 6.5, 1, 0.5); panel('#ffffff', 2.2, 6, 1.2, 1, -5, 4); panel('#ffffff', 3, 5, 5, 0, 2, -7);
    const map = keep(pmrem.fromScene(box, 0.03)).texture;
    box.children.forEach(m => { m.geometry.dispose(); m.material.dispose(); });
    return map;
  };
  const rooms = { dark: studio('#1B222B', 1), light: studio('#A9B4BC', 1) };
  pmrem.dispose();
  const key = new T.DirectionalLight('#ffffff', 1.3); key.position.set(-2, 4, 5); scene.add(key);

  const watches = names.map(name => { const w = makeWatch(MODELS[name], words, keep); w.visible = false; scene.add(w); return w; });
  const shade = keep(picture(256, 64, (g, w, h) => { g.scale(1, h / w); const v = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); v.addColorStop(0, 'rgba(0,0,0,.9)'); v.addColorStop(0.5, 'rgba(0,0,0,.35)'); v.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = v; g.fillRect(0, 0, w, w); }));
  const shadows = watches.map(() => { const m = new T.Mesh(keep(new T.PlaneGeometry(1.5, 0.22)), keep(new T.MeshBasicMaterial({ map: shade, transparent: true, depthWrite: false }))); m.position.set(0, -0.98, -0.4); scene.add(m); return m; });

  let far = 2, dim = 0.5;
  return {
    /** slot — место для часов на экране: { x, y, w, h } в пикселях сцены. */
    resize(w, h, slot) {
      renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
      renderer.setSize(w, h, false);
      const unit = Math.min(slot.h / 2.1, slot.w / 1.45);       // пикселей в единице
      camera.position.z = h / unit / 2 / Math.tan(camera.fov * Math.PI / 360);
      camera.aspect = w / h;
      camera.setViewOffset(w, h, w / 2 - slot.x, h / 2 - slot.y, w, h);
      far = w / 2 / unit + 1.15;                                // за краем экрана
    },
    theme(name) { scene.environment = rooms[name]; dim = name === 'light' ? 0.34 : 0.75; },
    /** at — какие часы в центре, дробное число; time — секунды парения. */
    draw(at, time) {
      watches.forEach((watch, n) => {
        const t = at - n + 0.5;                                 // 0…1 — часы на сцене, 0.5 — в центре
        const on = t > -0.2 && t < 1.2;
        watch.visible = shadows[n].visible = on;
        if (!on) return;
        const come = 1 - ease(span(t, -0.2, 0.2)), go = ease(span(t, 0.8, 1.2)), bob = Math.sin(time * 1.25 + n) * 0.035;
        watch.position.set(come * far - go * far, bob, 0);
        // Полный оборот по пути в центр, потом экран смотрит на зрителя.
        watch.rotation.y = -0.3 + come * 1.5 - go * 1.3 + ease(span(t, 0.08, 0.5)) * TAU + Math.sin(time * 0.7 + n * 2) * 0.09;
        watch.rotation.x = 0.2 + Math.sin(time * 0.9 + n) * 0.04;
        watch.rotation.z = Math.sin(time * 0.55 + n) * 0.03 + come * 0.25 - go * 0.25;
        watch.scale.setScalar(1 + Math.sin(time * 1.25 + n + 0.8) * 0.012);
        shadows[n].position.x = watch.position.x;
        shadows[n].scale.setScalar(1 - bob * 3);
        shadows[n].material.opacity = dim * (1 - bob * 6);
      });
      renderer.render(scene, camera);
    },
    info: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }),
    destroy() { trash.forEach(t => t.dispose()); renderer.dispose(); },
  };
}
