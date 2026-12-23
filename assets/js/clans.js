/* =========================================================================
   clans.js — сцена с кланами в блоке «Соревнуйся со всем городом».

   Прокрутка → прогресс → кадр. Кадр рисуется, только когда что-то
   изменилось. 3D загружается, когда блок подходит к экрану. Без WebGL и
   при «уменьшении движения» вместо сцены план с кнопками «До» и «После».
   ========================================================================= */
import { state, stage, score, cells, contested, routes, R } from './clans-story.js';

const root = document.querySelector('.clans');
if (root) start();

function start() {
  const $ = q => root.querySelector(q);
  const S = JSON.parse(document.getElementById('clans-text').textContent);
  const stageBox = $('.clans-stage'), canvas = $('canvas'), tagBox = $('.clans-tags'), caption = $('.clans-caption');
  const views = $('.clans-views'), hint = $('.clans-hint'), [ours, theirs] = root.querySelectorAll('.clans-score b');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const light = () => document.documentElement.dataset.theme === 'light';
  let scene = null, frame = 0, onlyMe = false, still = false, after = 1, far = true;

  const ask = () => { if (!frame && !far) frame = requestAnimationFrame(paint); };
  const progress = () => Math.min(1, Math.max(0, -root.getBoundingClientRect().top / (root.offsetHeight - innerHeight)));
  const put = (e, text) => { if (e.textContent !== String(text)) e.textContent = text; };

  function buttons(list) {
    views.replaceChildren(...list.map(([text, value, chosen, pick]) => {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = text;
      b.setAttribute('aria-pressed', chosen() === value);
      b.addEventListener('click', () => { pick(value); [...views.children].forEach((e, n) => e.setAttribute('aria-pressed', chosen() === list[n][1])); paint(); });
      return b;
    }));
  }

  const tags = {};
  function showTags(list, strength) {
    const seen = new Set();
    for (const item of list) {
      if (!item.on) continue;
      seen.add(item.id);
      const e = tags[item.id] ||= tagBox.appendChild(document.createElement('span'));
      e.className = 'is-' + item.id;
      put(e, item.id.startsWith('cell') ? S.strength + ' ' + strength : S[item.id]);
      e.hidden = false;
      e.style.transform = `translate(${Math.round(Math.min(stageBox.clientWidth - 40, Math.max(40, item.x)))}px,${Math.round(item.y)}px) translate(-50%,-100%)`;
    }
    for (const id in tags) if (!seen.has(id)) tags[id].hidden = true;
  }

  function paint() {
    frame = 0;
    const p = still ? after : progress(), s = state(p);
    put(caption, S.steps[still && !after ? 0 : stage(p)]);
    const [a, b] = score(s.take);
    put(ours, a); put(theirs, b);
    if (still) { $('.clans-plan').innerHTML = plan(after); return; }
    if (p < 0.86 && onlyMe) { onlyMe = false; choose(); }
    views.hidden = p < 0.86;
    hint.classList.toggle('is-off', p > 0.02);
    if (scene) showTags(scene.draw(p, onlyMe), s.strength);
  }
  const choose = () => buttons([[S.mine, true, () => onlyMe, v => { onlyMe = v; }], [S.all, false, () => onlyMe, v => { onlyMe = v; }]]);

  /* План района: те же соты и маршруты, север сверху. */
  function plan(done) {
    const ink = light() ? '#0B1118' : '#fff';
    const corners = c => Array.from({ length: 6 }, (_, n) => `${(c.x + Math.sin(n * Math.PI / 3) * R * 0.93).toFixed(2)},${(c.z + Math.cos(n * Math.PI / 3) * R * 0.93).toFixed(2)}`).join(' ');
    const line = (r, color, w) => `<polyline points="${r.points.map(p => p.map(v => v.toFixed(2)).join()).join(' ')}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"/>`;
    const sign = { a: 'M-.7.5-.2-.4 0 0 .2-.3.7.5z', b: 'M0-.7.15-.15.7 0 .15.15 0 .7-.15.15-.7 0-.15-.15z' };
    return `<svg viewBox="-14.4 -11.2 28.8 22.4" role="img" aria-label="${done ? S.after : S.before}: ${score([done, done]).join(' / ')}"><g transform="rotate(180)">${cells.map(c => {
      const hot = contested.includes(c), a = hot ? done : c.ours, color = a ? '#00C7BE' : '#FF6B35';
      return `<polygon points="${corners(c)}" fill="${color}" fill-opacity="${hot ? 0.75 : 0.35}" stroke="${hot ? ink : color}" stroke-width="${hot ? 0.16 : 0.08}"${a ? '' : ' stroke-dasharray=".35 .2"'}/><path transform="translate(${c.x.toFixed(2)} ${c.z.toFixed(2)}) rotate(180)" d="${sign[a ? 'a' : 'b']}" fill="${ink}" fill-opacity="${hot ? 1 : 0.6}"/>`;
    }).join('')}<rect x="-4.03" y="0" width="8.4" height="11" fill="#4F9E62" fill-opacity=".28"/>${done ? line(routes.lena, '#5AC8FA', 0.16) + line(routes.max, '#AF7BFF', 0.16) + line(routes.you, light() ? '#3F5F00' : '#CCFF40', 0.3) : ''}</g></svg>`;
  }

  function goStill() {
    if (still) return;
    still = true; far = false;
    scene?.destroy(); scene = null;
    root.classList.remove('is-live'); root.classList.add('is-static');
    views.hidden = false;
    buttons([[S.before, 0, () => after, v => { after = v; }], [S.after, 1, () => after, v => { after = v; }]]);
    paint();
  }
  function size() {
    if (scene) scene.resize(stageBox.clientWidth, stageBox.clientHeight, innerWidth > 760 ? Math.min(170, innerWidth * 0.1) : 0);
    ask();
  }
  async function load() {
    try {
      const { createScene } = await import('./clans-scene.js');
      const made = await createScene(canvas, { small: Math.min(innerWidth, innerHeight) < 600 });
      if (still) { made.destroy(); return; }
      scene = made;
      scene.theme(light() ? 'light' : 'dark');
      size();
      root.classList.add('is-ready');
    } catch (error) { console.warn('clans.js: показан план,', error.message); goStill(); }
  }

  if (calm.matches || !window.WebGL2RenderingContext) { goStill(); }
  else {
    root.classList.add('is-live');
    choose();
    let asked = false;
    new IntersectionObserver(([entry]) => {
      far = !entry.isIntersecting;
      if (!far && !asked) { asked = true; load(); }
      ask();
    }, { rootMargin: '120% 0px' }).observe(root);
    addEventListener('scroll', ask, { passive: true });
    addEventListener('resize', size);
    canvas.addEventListener('webglcontextlost', goStill);
    calm.addEventListener('change', () => { if (calm.matches) goStill(); });
  }
  new MutationObserver(() => { scene?.theme(light() ? 'light' : 'dark'); if (still) paint(); else ask(); })
    .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
}
