/* =========================================================================
   story.js — данные и правила сцены с кланами. Без графики.

   Всё состояние — чистая функция прогресса p от 0 до 1: где бегун, какая
   сила у сот, кто владелец, какой счёт. Один и тот же p всегда даёт один
   и тот же кадр, в какую бы сторону ни шла прокрутка.

   Правила — как на сервере (runcell/internal/cells/cells.go):
     • чужая сота с силой 2 и выше теряет 1 за каждую чужую тренировку;
     • чужая сота с силой 1 переходит к тому, кто через неё пробежал;
     • считает сервер, когда тренировка закончена, а не на бегу.

   Единица — 100 м. x растёт на запад, z — к парку: смотрим на город с севера.
   Начало координат — 59-я улица посередине южного края Центрального парка.
   ========================================================================= */

export const R = 2, DX = Math.sqrt(3) * R, DZ = 1.5 * R;
export const A = 'a', B = 'b';
const x = metres => (metres - 403) / 100;

/* ---- Соты: 46 штук, 22 наши и 24 соперников ------------------------------ */
// [ряд, первая колонка, всего, наших слева]; ряд 0 — вдоль 59-й улицы.
const ROWS = [[-3, -2, 5, 2], [-2, -3, 8, 4], [-1, -3, 7, 3], [0, -3, 8, 3], [1, -3, 7, 4], [2, -2, 6, 3], [3, -2, 5, 3]];
export const cells = ROWS.flatMap(([row, first, total, ours]) =>
  Array.from({ length: total }, (_, n) => {
    const col = first + n;
    const mine = n < ours;
    return {
      row, col, x: x(230) + DX * (col + (row & 1 ? 0.5 : 0)), z: row * DZ,
      clan: mine ? A : B, contested: false,
      // Кто из наших держит соту. Клан только объединяет соты на карте.
      owner: mine ? (row > 0 ? 'lena' : row < 0 ? 'max' : 'you') : 'rival',
    };
  }));
export const contested = cells.filter(c => c.row === 0 && (c.col === 0 || c.col === 1));
contested.forEach(c => { c.contested = true; });

/* ---- Улицы ----------------------------------------------------------------- */
export const AVENUES = [-1140, -940, -740, -540, -400, -270, -140, 0, 280, 560, 805, 1049, 1293, 1537, 1781].map(x);
export const PARK = { x0: x(0), x1: x(805) };
export const STREET = 0.805;

/* ---- Маршруты --------------------------------------------------------------- */
function path(points) {
  const at = [0];
  for (let n = 1; n < points.length; n++) at.push(at[n - 1] + Math.hypot(points[n][0] - points[n - 1][0], points[n][1] - points[n - 1][1]));
  const length = at.at(-1);
  return {
    points, length,
    point(t) {
      const d = Math.min(1, Math.max(0, t)) * length;
      let n = 1;
      while (n < points.length - 1 && at[n] < d) n++;
      const k = (d - at[n - 1]) / (at[n] - at[n - 1]), [a, b] = [points[n - 1], points[n]];
      return { x: a[0] + (b[0] - a[0]) * k, z: a[1] + (b[1] - a[1]) * k, dir: Math.atan2(b[0] - a[0], b[1] - a[1]) };
    },
  };
}
function smooth(points) {
  const out = [];
  for (let n = 0; n < points.length - 1; n++) {
    const [p0, p1, p2, p3] = [points[Math.max(0, n - 1)], points[n], points[n + 1], points[Math.min(points.length - 1, n + 2)]];
    for (let s = 0; s < 10; s++) {
      const t = s / 10;
      out.push([0, 1].map(i => 0.5 * (2 * p1[i] + (p2[i] - p0[i]) * t + (2 * p0[i] - 5 * p1[i] + 4 * p2[i] - p3[i]) * t * t + (3 * p1[i] - p0[i] - 3 * p2[i] + p3[i]) * t * t * t)));
    }
  }
  return [...out, points.at(-1)];
}

// Общий маршрут вдоль парка: от Парк-авеню до Коламбус-сёркл, 1,1 км.
const you = path([[x(-270), 0], [x(805), 0]]);

export const routes = {
  // A и C. Трое бежали разными улицами через одни и те же две соты.
  duel: {
    lena: path([[x(0), 5.6], [x(0), 1.2], ...smooth([[-3.9, 1], [-2.6, 1.15], [-1.5, 0.95], [0, 0.72], [1.5, 1], [2.7, 1.05]])]),
    max: path([[x(-400), -4], [x(-400), -STREET], [3.1, -STREET]]),
    you,
    rival: path([[x(1781), 0], [x(1010), 0]]),
  },
  // B. Каждый обежал свои соты.
  layers: {
    lena: path([[x(-540), 2.4], [x(-540), 3.22], [x(0), 3.22], ...smooth([[-3.6, 3.2], [-1.6, 2.7], [0, 3], [1.1, 4.4], [0.3, 6], [-1.5, 6.4], [-3.7, 6.3]]), [x(0), 6.44], [x(-270), 6.44], [x(-270), 8.86], [x(0), 8.86], ...smooth([[-3.8, 8.9], [-1, 9.1], [1.6, 8.7]])]),
    max: path([[x(-540), -2.415], [x(280), -2.415], [x(280), -5.635], [x(-740), -5.635], [x(-740), -8.855], [x(-140), -8.855]]),
    you: path([[x(-540), 0], [x(805), 0]]),
  },
};

/* ---- Ход истории -------------------------------------------------------------- */
export const span = (p, a, b) => Math.min(1, Math.max(0, (p - a) / (b - a)));
export const ease = t => t * t * (3 - 2 * t);

export const STAGES = { a: [0, 0.15, 0.4, 0.7, 0.86], b: [0, 0.14, 0.36, 0.56, 0.78], c: [0, 0.2, 0.64, 0.84] };
export const stage = (variant, p) => STAGES[variant].filter(at => p >= at).length - 1;

export function state(variant, p) {
  // take — насколько каждая спорная сота перешла к нам: 0 — чужая, 1 — наша.
  if (variant === 'b') {
    const run = { lena: ease(span(p, 0.15, 0.34)), max: ease(span(p, 0.37, 0.54)), you: ease(span(p, 0.57, 0.76)) };
    return { run, take: [1, 1], strength: 1, merge: ease(span(p, 0.8, 0.95)) };
  }
  if (variant === 'c') {
    const t = span(p, 0.1, 0.62);
    return { run: { lena: 1, max: 1, you: t, rival: t }, take: [ease(span(p, 0.67, 0.74)), ease(span(p, 0.75, 0.82))], strength: 1 };
  }
  const run = { lena: span(p, 0.13, 0.25), max: span(p, 0.26, 0.38), you: span(p, 0.42, 0.69) };
  const take = [ease(span(p, 0.72, 0.77)), ease(span(p, 0.79, 0.84))];
  return { run, take, strength: 3 - (run.lena === 1) - (run.max === 1) };
}

/* B: на какой доле маршрута участник попадает в соту. */
const reached = new Map();
export const holder = c => c.contested ? 'you' : c.owner;
export function reach(c) {
  if (!reached.has(c)) {
    const route = routes.layers[holder(c)];
    let best = Infinity;
    for (let n = 0; n <= 200; n++) {
      const q = route.point(n / 200), d = Math.hypot(q.x - c.x, q.z - c.z);
      if (d < best) { best = d; reached.set(c, Math.min(0.96, Math.max(0.04, n / 200))); }
    }
  }
  return reached.get(c);
}
export const gathered = (who, t) => cells.filter(c => holder(c) === who && reach(c) <= t).length;

/** Счёт считается по карте, а не записан заранее. */
export function score(take) {
  let ours = 0;
  for (const c of cells) {
    const n = contested.indexOf(c);
    if (n < 0 ? c.clan === A : take[n] > 0.5) ours++;
  }
  return [ours, cells.length - ours];
}
