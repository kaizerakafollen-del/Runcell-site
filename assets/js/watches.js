/* =========================================================================
   watches.js — 3D-часы в блоке «Синхронизация» (_includes/sync.html).

   Прокрутка ведёт часы: выезжают справа, поворачиваются в центре, уходят
   влево. В центре они парят сами, пока блок виден; кнопка останавливает
   парение. Без WebGL и при «уменьшении движения» остаётся сетка карточек.
   ========================================================================= */
const root = document.getElementById('sync');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
if (root && !calm.matches && window.WebGL2RenderingContext) start();

function start() {
  const STEP = 0.72;                       // экранов прокрутки на одни часы
  const { models, words } = JSON.parse(document.getElementById('sync-data').textContent);
  const stage = root.querySelector('.sync-stage'), canvas = stage.querySelector('canvas'), slot = stage.querySelector('.sync-slot');
  const items = [...stage.querySelectorAll('.sync-item')], nav = stage.querySelector('.sync-nav');
  const dots = [...nav.querySelectorAll('.sync-dot')], pause = nav.querySelector('.sync-pause');
  const last = models.length - 1;
  let scene = null, frame = 0, visible = false, paused = false, before = 0, time = 0, off = false, shown = -1;

  root.classList.add('is-live');
  root.style.setProperty('--sync-height', (last * STEP + 1.25) * 100);
  nav.hidden = false;

  const top = () => root.querySelector('.sync-track').getBoundingClientRect().top;
  /** 0 — первые часы в центре, last — последние. До начала блока отрицательное. */
  const position = () => Math.min(last, Math.max(-0.75, -top() / (innerHeight * STEP) - 0.1));

  function paint(now) {
    frame = 0;
    if (!visible || off) return;
    if (!paused) time += Math.min(0.05, (now - before) / 1000);
    before = now;
    const at = position(), n = Math.max(0, Math.round(at));
    if (n !== shown) {
      shown = n;
      items.forEach((e, i) => e.classList.toggle('is-on', i === n));
      dots.forEach((e, i) => (i === n ? e.setAttribute('aria-current', 'true') : e.removeAttribute('aria-current')));
    }
    scene?.draw(at, time);
    if (!paused && scene) ask();
  }
  const ask = () => { if (!frame && visible && !off) frame = requestAnimationFrame(paint); };

  function size() {
    if (scene) {
      const a = stage.getBoundingClientRect(), b = slot.getBoundingClientRect();
      scene.resize(stage.clientWidth, stage.clientHeight, { x: b.left - a.left + b.width / 2, y: b.top - a.top + b.height / 2, w: b.width, h: b.height });
    }
    ask();
  }
  const look = () => { scene?.theme(document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'); ask(); };
  const label = () => { pause.setAttribute('aria-label', paused ? pause.dataset.play : pause.dataset.pause); pause.classList.toggle('is-paused', paused); root.classList.toggle('is-still', paused); };

  function stop() {
    if (off) return;
    off = true;
    scene?.destroy(); scene = null;
    root.classList.remove('is-live', 'is-ready');
    nav.hidden = true;
  }
  async function load() {
    try {
      const [{ createScene }] = await Promise.all([import('./watches-scene.js'), document.fonts.load('700 40px Inter')]);
      if (off) return;
      scene = createScene(canvas, models, words);
      look(); size();
      root.classList.add('is-ready');
    } catch (error) { console.warn('watches.js: показаны карточки,', error.message); stop(); }
  }

  dots.forEach((dot, n) => dot.addEventListener('click', () => scrollTo({ top: scrollY + top() + (n + 0.1) * STEP * innerHeight, behavior: 'smooth' })));
  pause.addEventListener('click', () => { paused = !paused; label(); before = performance.now(); ask(); });
  label();

  let asked = false;
  new IntersectionObserver(([e]) => { if (e.isIntersecting && !asked) { asked = true; load(); } }, { rootMargin: '150% 0px' }).observe(root);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; ask(); }).observe(stage);
  addEventListener('scroll', ask, { passive: true });
  addEventListener('resize', size);
  canvas.addEventListener('webglcontextlost', stop);
  calm.addEventListener('change', () => { if (calm.matches) stop(); });
  new MutationObserver(look).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
}
