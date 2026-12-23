/* =========================================================================
   sport.js — фон блока «Что ещё есть в приложении»: бегун, пешеход и
   велосипедист движутся по сотам, и соты под ними загораются.

   Фигуры рисуются кодом: углы суставов заданы ключевыми позами шага.
   Анимация идёт, только пока блок виден; при «уменьшении движения»
   остаётся один неподвижный кадр.
   ========================================================================= */
(function () {
  'use strict';

  const canvas = document.querySelector('.sport canvas');
  if (!canvas) return;
  const g = canvas.getContext('2d');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const LIME = '#CCFF40', DIM = '#6E8F1C', RAD = Math.PI / 180;

  // Позы одной ноги за цикл: [доля цикла, бедро вперёд, сгиб колена], градусы.
  const RUN = [[0, 32, 14], [0.13, 12, 38], [0.32, -24, 14], [0.46, -20, 62], [0.6, 14, 112], [0.76, 52, 92], [0.9, 48, 34], [1, 32, 14]];
  const WALK = [[0, 24, 4], [0.14, 12, 16], [0.42, -16, 6], [0.56, -20, 34], [0.7, 8, 62], [0.86, 27, 26], [1, 24, 4]];
  const pose = (keys, t) => {
    t = ((t % 1) + 1) % 1;
    let n = 0;
    while (keys[n + 1][0] < t) n++;
    const a = keys[n], b = keys[n + 1];
    let k = (t - a[0]) / (b[0] - a[0]);
    k = k * k * (3 - 2 * k);
    return [a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  };
  const step = (p, angle, len) => [p[0] + Math.sin(angle * RAD) * len, p[1] + Math.cos(angle * RAD) * len];

  // Сужающаяся часть тела: от радиуса a к радиусу b.
  function limb(p, q, a, b, color) {
    const t = Math.atan2(q[1] - p[1], q[0] - p[0]);
    g.fillStyle = color;
    g.beginPath();
    g.arc(p[0], p[1], a, t + Math.PI / 2, t - Math.PI / 2);
    g.arc(q[0], q[1], b, t - Math.PI / 2, t + Math.PI / 2);
    g.closePath();
    g.fill();
  }
  const ball = (p, r, color) => { g.fillStyle = color; g.beginPath(); g.arc(p[0], p[1], r, 0, 7); g.fill(); };

  function leg(hip, a, bend, color) {
    const knee = step(hip, a, 0.25), ankle = step(knee, a - bend, 0.245);
    limb(hip, knee, 0.052, 0.036, color);
    limb(knee, ankle, 0.037, 0.019, color);
    limb(ankle, step(ankle, a - bend + 82, 0.075), 0.021, 0.015, color);
    return ankle[1];
  }
  function arm(shoulder, a, bend, color) {
    const elbow = step(shoulder, a, 0.155), hand = step(elbow, a + bend, 0.145);
    limb(shoulder, elbow, 0.034, 0.024, color);
    limb(elbow, hand, 0.024, 0.017, color);
    ball(hand, 0.022, color);
  }
  function upper(hip, lean, far, near) {
    const neck = step(hip, 180 - lean, 0.3), head = step(neck, 180 - lean * 1.1, 0.115);
    far(neck);
    limb(hip, neck, 0.058, 0.07, LIME);
    limb(neck, head, 0.03, 0.03, LIME);
    ball([head[0] + 0.012, head[1]], 0.062, LIME);
    near(neck);
  }

  function walker(t, keys, lean, swing, bend) {
    const [a1, b1] = pose(keys, t), [a2, b2] = pose(keys, t + 0.5);
    // Стопа опорной ноги всегда на земле, поэтому корпус качается сам.
    const low = (a, b) => Math.cos(a * RAD) * 0.25 + Math.cos((a - b) * RAD) * 0.245;
    const air = keys === RUN ? 0.025 * Math.max(0, Math.sin((t * 2 - 0.62) * Math.PI * 2)) : 0;
    const hip = [0, -Math.max(low(a1, b1), low(a2, b2)) - 0.02 - air];
    const s = Math.cos(t * Math.PI * 2) * swing;
    leg(hip, a2, b2, DIM);
    upper(hip, lean, neck => arm(neck, s + 4, bend, DIM), () => {});
    leg(hip, a1, b1, LIME);
    const neck = step(hip, 180 - lean, 0.29);
    g.save(); g.shadowColor = '#080C12'; g.shadowBlur = 10; arm(neck, -s + 4, bend, LIME); g.restore();
  }

  function cyclist(t) {
    const R = 0.19, back = [-0.27, -R], front = [0.3, -R], crank = [-0.02, -0.17], seat = [-0.13, -0.53], bar = [0.21, -0.56];
    g.lineCap = g.lineJoin = 'round';
    const line = (pts, w, color) => { g.strokeStyle = color; g.lineWidth = w; g.beginPath(); pts.forEach((p, n) => g[n ? 'lineTo' : 'moveTo'](...p)); g.stroke(); };
    const pedal = shift => { const a = t * Math.PI * 2 + shift; return [crank[0] + Math.cos(a) * 0.085, crank[1] + Math.sin(a) * 0.085]; };
    const hip = [-0.12, -0.6];
    const ride = (foot, color) => {
      const dx = foot[0] - hip[0], dy = foot[1] - 0.03 - hip[1], d = Math.min(0.488, Math.hypot(dx, dy));
      const base = Math.atan2(dx, dy) / RAD, k = Math.acos(Math.min(1, d / 2 / 0.247)) / RAD;
      leg(hip, base + k, 2 * k, color);
    };
    ride(pedal(Math.PI), DIM);
    for (const c of [back, front]) {
      g.strokeStyle = '#F4F7FA'; g.lineWidth = 0.016; g.beginPath(); g.arc(c[0], c[1], R - 0.01, 0, 7); g.stroke();
      g.lineWidth = 0.004;
      for (let n = 0; n < 5; n++) { const a = t * 2.4 + n * Math.PI / 5; g.beginPath(); g.moveTo(c[0] - Math.cos(a) * R * 0.93, c[1] - Math.sin(a) * R * 0.93); g.lineTo(c[0] + Math.cos(a) * R * 0.93, c[1] + Math.sin(a) * R * 0.93); g.stroke(); }
    }
    line([back, crank, [0.2, -0.47], [-0.11, -0.45], back], 0.018, '#F4F7FA');
    line([crank, seat], 0.018, '#F4F7FA'); line([front, [0.2, -0.47], bar, [0.27, -0.55]], 0.018, '#F4F7FA');
    line([[-0.18, -0.54], [-0.07, -0.54]], 0.026, '#F4F7FA');
    ride(pedal(0), LIME);
    const neck = [0.1, -0.83];
    limb(hip, neck, 0.055, 0.062, LIME);
    ball([0.195, -0.92], 0.062, LIME);
    const elbow = [0.16, -0.67];
    limb(neck, elbow, 0.033, 0.024, LIME); limb(elbow, [0.26, -0.57], 0.024, 0.018, LIME);
  }

  // Скорость — в ростах фигуры в секунду. Быстрые выходят раньше медленных,
  // поэтому фигуры не догоняют друг друга и не накладываются.
  const TEAM = [
    { draw: t => cyclist(t * 1.15), speed: 1.7 },
    { draw: t => walker(t * 1.42, RUN, 9, 42, 92), speed: 1.05 },
    { draw: t => walker(t * 0.95, WALK, 2, 26, 18), speed: 0.5 },
  ];

  let w = 0, h = 0, frame = 0, visible = false, last = 0, time = null;
  const heat = new Map();

  function draw(dt) {
    const dpr = canvas.width / w, tall = Math.min(h * 0.74, w * 0.52), ground = h * 0.86, span = w + tall * 1.2;
    const cross = TEAM.map(m => span / (m.speed * tall));
    const start = [0, cross[0] * 0.4, cross[0] * 0.4 + cross[1] * 0.4];
    const period = start[2] + cross[2] - cross[0] * 0.8;
    time = time === null ? cross[0] * 0.72 : time + dt;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const feet = TEAM.map((m, n) => {
      const t = (((time - start[n]) % period) + period) % period;
      return t * m.speed * tall - tall * 0.6;
    });

    // Дорожка из сот в перспективе; под ногами они загораются и медленно гаснут.
    const r = tall * 0.15;
    for (let row = 1; row >= -1; row--) for (let n = -1; n * r * 1.5 < w + r * 2; n++) {
      const x = n * r * 1.5, y = ground + (row + (n & 1) / 2 - 0.25) * r * 0.62, id = n + ':' + row;
      let v = Math.max(0, (heat.get(id) || 0) - dt / 2.6);
      if (row === 0 && feet.some(f => Math.abs(f - x) < r * 0.8)) v = 1;
      heat.set(id, v);
      g.beginPath();
      for (let c = 0; c < 6; c++) g[c ? 'lineTo' : 'moveTo'](x + Math.cos(c * Math.PI / 3) * r * 0.94, y + Math.sin(c * Math.PI / 3) * r * 0.94 * 0.36);
      g.closePath();
      g.fillStyle = LIME; g.globalAlpha = 0.04 + 0.42 * v; g.fill();
      g.strokeStyle = LIME; g.lineWidth = 1.5; g.globalAlpha = 0.16 + 0.8 * v; g.stroke();
    }
    g.globalAlpha = 1;
    TEAM.forEach((m, n) => {
      g.save();
      g.translate(feet[n], ground);
      g.scale(tall, tall);
      m.draw(time);
      g.restore();
    });
  }

  function loop(now) {
    frame = 0;
    draw(Math.min(0.05, (now - last) / 1000));
    last = now;
    if (visible && !calm.matches && !document.hidden) frame = requestAnimationFrame(loop);
  }
  const wake = () => { if (!frame && visible && !calm.matches) { last = performance.now(); frame = requestAnimationFrame(loop); } };

  new ResizeObserver(() => {
    w = canvas.clientWidth; h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    draw(0);
  }).observe(canvas);
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; wake(); }).observe(canvas);
  document.addEventListener('visibilitychange', wake);
})();
