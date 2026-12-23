/* =========================================================================
   clans-story.js — данные и правила сцены с кланами. Без графики.

   Всё состояние — чистая функция прогресса p от 0 до 1: где бегун, какая
   сила у сот, кто владелец. Один и тот же p всегда даёт один и тот же
   кадр, в какую бы сторону ни шла прокрутка.

   Правила — как на сервере (runcell/internal/cells/cells.go):
     • чужая сота с силой 2 и выше теряет 1 за каждую чужую тренировку;
     • чужая сота с силой 1 переходит к тому, кто через неё пробежал;
     • считает сервер, когда тренировка закончена, а не на бегу.

   Единица — 100 м. x растёт на запад, z — на север вдоль авеню: смотрим на
   город от парка. Начало координат — 59-я улица посередине южного края
   Центрального парка. Дома и улицы в assets/clans лежат в тех же осях.
   ========================================================================= */

export const R = 2, DX = Math.sqrt(3) * R, DZ = 1.5 * R;

// 46 сот по 300 м: [ряд, первая колонка, всего, наших слева]; ряд 0 — вдоль 59-й.
const ROWS = [[-3, -2, 5, 2], [-2, -3, 8, 4], [-1, -3, 7, 3], [0, -3, 8, 3], [1, -3, 7, 4], [2, -2, 6, 3], [3, -2, 5, 3]];
export const cells = ROWS.flatMap(([row, first, total, ours]) =>
  Array.from({ length: total }, (_, n) => ({
    x: DX * (first + n - 0.5 + (row & 1 ? 0.5 : 0)), z: row * DZ, row, col: first + n, ours: n < ours,
  })));
export const contested = cells.filter(c => c.row === 0 && (c.col === 0 || c.col === 1));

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
      const k = (d - at[n - 1]) / (at[n] - at[n - 1]), a = points[n - 1], b = points[n];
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
// Трое бежали разными улицами через одни и те же две соты.
export const routes = {
  // 5-я авеню, дорожка у пруда и Сентер-драйв.
  lena: path([[-4.03, 5.6], [-4.03, 0.75], ...smooth([[-3.7, 0.4], [-2.6, 0.3], [-1.5, 0.28], [-0.7, 0.36], [0.2, 1.05], [1.1, 1.02], [2, 0.94], [2.9, 1.15]])]),
  // 58-я улица от Парк-авеню.
  max: path([[-6.7, -4], [-6.7, -0.79], [3.1, -0.8]]),
  // Сентрал-Парк-Саут: от 5-й авеню до Коламбус-сёркл.
  you: path([[-4.02, 0], [4.02, 0]]),
};

export const span = (p, a, b) => Math.min(1, Math.max(0, (p - a) / (b - a)));
export const ease = t => t * t * (3 - 2 * t);
export const STAGES = [0, 0.13, 0.4, 0.7, 0.86];
export const stage = p => STAGES.filter(at => p >= at).length - 1;

/** take — насколько каждая спорная сота перешла к нам: 0 — чужая, 1 — наша. */
export function state(p) {
  const run = { lena: span(p, 0.13, 0.25), max: span(p, 0.26, 0.38), you: span(p, 0.42, 0.69) };
  return {
    run, strength: 3 - (run.lena === 1) - (run.max === 1),
    take: [ease(span(p, 0.72, 0.77)), ease(span(p, 0.79, 0.84))],
  };
}

/** Счёт считается по карте, а не записан заранее. */
export function score(take) {
  const ours = cells.filter(c => { const n = contested.indexOf(c); return n < 0 ? c.ours : take[n] > 0.5; }).length;
  return [ours, cells.length - ours];
}
