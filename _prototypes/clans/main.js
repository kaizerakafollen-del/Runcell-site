/* Прототип: прокрутка → прогресс → кадр. Кадр рисуется, только если что-то изменилось. */
import S from './strings.js';
import { state, stage, score, cells, gathered, routes, R } from './story.js';

const $ = q => document.querySelector(q), $$ = q => [...document.querySelectorAll(q)];
const query = new URLSearchParams(location.search);
const lang = ['ru', 'en', 'es'].includes(query.get('lang')) ? query.get('lang') : 'ru';
const t = key => S[key][lang];
const root = document.documentElement, clan = $('.clan'), stageBox = $('.stage'), canvas = $('canvas'), scrub = $('#scrub');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
let variant = ['a', 'b', 'c'].includes(query.get('v')) ? query.get('v') : 'a';
let focus = null, view = null, scene = null, still = false, frame = 0;

root.lang = lang;
$$('[data-t]').forEach(e => { e.textContent = t(e.dataset.t); });
$('.clan-a span').textContent = t('clan_a'); $('.clan-b span').textContent = t('clan_b');

const room = () => clan.offsetHeight - innerHeight;
const progress = () => still ? stillAt : Math.min(1, Math.max(0, (scrollY - clan.offsetTop) / room()));
let stillAt = 1;
const ask = () => { if (!frame) frame = requestAnimationFrame(paint); };

const VIEWS = {
  a: [['mine', 'mine'], [null, 'all']],
  b: [['lena', 'friend_1'], ['max', 'friend_2'], ['you', 'you'], [null, 'all']],
  c: [['a', 'clan_a'], ['b', 'clan_b']],
};
function buildViews() {
  const box = $('.views');
  box.replaceChildren(...(still ? [[0, 'before'], [1, 'after']] : VIEWS[variant]).map(([value, key]) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = t(key);
    const chosen = () => still ? stillAt === value : variant === 'c' ? view === value : focus === value;
    b.setAttribute('aria-pressed', chosen());
    b.addEventListener('click', () => {
      if (still) stillAt = value;
      else if (variant === 'c') view = view === value && innerWidth > innerHeight * 0.85 ? null : value;
      else focus = value;
      buildViews(); ask();
    });
    return b;
  }));
}

const tags = {};
function showTags(list, s) {
  const seen = new Set();
  for (const item of list) {
    if (!item.on) continue;
    seen.add(item.id);
    const e = tags[item.id] ||= $('.tags').appendChild(document.createElement(item.id === 'you' ? 'b' : 'span'));
    e.className = item.id;
    e.textContent = item.id.startsWith('cell') ? `${t('strength')} ${s.strength}` : { you: t('you'), lena: t('friend_1'), max: t('friend_2'), rival: t('clan_b') }[item.id];
    e.hidden = false;
    e.style.transform = `translate(${Math.round(item.x)}px,${Math.round(item.y)}px) translate(-50%,-100%)`;
  }
  for (const id in tags) if (!seen.has(id)) tags[id].hidden = true;
}

function paint() {
  frame = 0;
  const p = progress(), s = state(variant, p);
  scrub.value = Math.round(p * 1000);
  scrub.nextElementSibling.textContent = Math.round(p * 100) + '%';
  const caption = t2(variant, still ? (stillAt ? S[variant].length - 1 : 0) : stage(variant, p));
  if ($('.caption').textContent !== caption) $('.caption').textContent = caption;

  const box = $('.score');
  if (variant === 'b' && !still) {           // вклад участников: считаем соты, по которым уже пробежали
    if (!box.classList.contains('three')) people(box);
    ['lena', 'max', 'you'].forEach(who => { box.querySelector(`[data-who=${who}]`).textContent = gathered(who, s.run[who]); });
  } else {
    if (box.classList.contains('three')) clans(box);
    const [ours, theirs] = score(s.take);
    $('.clan-a b').textContent = ours; $('.clan-b b').textContent = theirs;
  }
  $('.views').hidden = !still && variant === 'a' && p < 0.86;
  if (variant === 'a' && p < 0.86 && focus) { focus = null; buildViews(); }
  $('.hint').classList.toggle('is-off', p > 0.02);
  if (still) { $('.plan').innerHTML = plan(stillAt); return; }
  if (!scene) return;
  const tall = innerWidth < innerHeight * 0.85;
  const out = scene.draw(variant, p, { focus, view: variant === 'c' ? view || (tall ? 'a' : null) : null });
  $('.divider').style.opacity = out.split;
  showTags(out.tags, s);
}
const t2 = (v, n) => S[v][n][lang];
const original = $('.score').innerHTML;
function people(box) {
  box.classList.add('three');
  box.innerHTML = ['lena', 'max', 'you'].map((who, n) => `<div style="color:var(--text);border-top:4px solid ${['#5AC8FA', '#AF7BFF', '#CCFF40'][n]}"><span>${t(['friend_1', 'friend_2', 'you'][n])}</span><b data-who="${who}"></b></div>`).join('') + original.slice(original.indexOf('<p>'));
  $$('.score [data-t]').forEach(e => { e.textContent = t(e.dataset.t); });
}
function clans(box) {
  box.classList.remove('three'); box.innerHTML = original;
  $$('.score [data-t]').forEach(e => { e.textContent = t(e.dataset.t); });
  $('.clan-a span').textContent = t('clan_a'); $('.clan-b span').textContent = t('clan_b');
}

/* Неподвижный план: те же соты и маршрут, без WebGL. */
function plan(after) {
  const light = root.dataset.theme === 'light';
  const corner = (c, q) => Array.from({ length: 6 }, (_, n) => `${(c.x + Math.sin(n * Math.PI / 3) * q).toFixed(2)},${(c.z + Math.cos(n * Math.PI / 3) * q).toFixed(2)}`).join(' ');
  const line = (r, color, w) => `<polyline points="${r.points.map(p => p.map(v => v.toFixed(2)).join()).join(' ')}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"/>`;
  const SIGN = { a: 'M-.7.5-.2-.4 0 0 .2-.3.7.5z', b: 'M0-.7.15-.15.7 0 .15.15 0 .7-.15.15-.7 0-.15-.15z' };
  // На плане север сверху, как на карте: переворачиваем обе оси.
  return `<svg viewBox="-14.4 -11.2 28.8 22.4" role="img" aria-label="${t(after ? 'after' : 'before')}: ${score([after, after]).join(' / ')}"><g transform="rotate(180)">
    ${cells.map(c => { const a = c.contested ? after : c.clan === 'a'; return `<polygon points="${corner(c, R * 0.93)}" fill="${a ? '#00C7BE' : '#FF6B35'}" fill-opacity="${c.contested ? 0.75 : 0.35}" stroke="${c.contested ? (light ? '#0B1118' : '#fff') : a ? '#00C7BE' : '#FF6B35'}" stroke-width="${c.contested ? 0.16 : 0.08}" ${a ? '' : 'stroke-dasharray=".35 .2"'}/><path transform="translate(${c.x.toFixed(2)} ${c.z.toFixed(2)}) rotate(180)" d="${SIGN[a ? 'a' : 'b']}" fill="${light ? '#0B1118' : '#fff'}" fill-opacity="${c.contested ? 1 : 0.6}"/>`; }).join('')}
    <rect x="-4.03" y="0" width="8.05" height="11" fill="#4F9E62" fill-opacity=".28"/>
    ${after ? line(routes.duel.lena, '#5AC8FA', 0.16) + line(routes.duel.max, '#AF7BFF', 0.16) + line(routes.duel.you, light ? '#3F5F00' : '#CCFF40', 0.3) : ''}
  </g></svg>`;
}

function setVariant(next) {
  variant = next; focus = null; view = next === 'c' && innerWidth < innerHeight * 0.85 ? 'a' : null;
  $$('[data-variant]').forEach(b => b.setAttribute('aria-pressed', b.dataset.variant === next));
  buildViews(); ask();
}
$$('[data-variant]').forEach(b => b.addEventListener('click', () => setVariant(b.dataset.variant)));
scrub.addEventListener('input', () => {
  if (still) { stillAt = scrub.value > 500 ? 1 : 0; buildViews(); ask(); } else scrollTo({ top: clan.offsetTop + room() * scrub.value / 1000, behavior: 'instant' });
});
function setTheme(name) {
  root.dataset.theme = name;
  $('#theme').textContent = name === 'light' ? 'Тёмная тема' : 'Светлая тема';
  $('#theme').setAttribute('aria-label', $('#theme').textContent);
  scene?.theme(name); ask();
}
$('#theme').addEventListener('click', () => setTheme(root.dataset.theme === 'light' ? 'dark' : 'light'));

function size() {
  if (scene) scene.resize(stageBox.clientWidth, stageBox.clientHeight, innerWidth > 760 ? Math.min(190, innerWidth * 0.12) : 0);
  ask();
}
function goStill() {
  still = true; stillAt = 1; scene?.destroy(); scene = null;
  root.classList.add('is-static'); $('.plan').hidden = false;
  buildViews(); ask();
}

setTheme(query.get('theme') === 'light' ? 'light' : 'dark');
setVariant(variant);
if (calm.matches || query.has('static')) goStill();
else {
  try {
    const { createScene } = await import('./scene.js');
    scene = createScene(canvas, { small: Math.min(innerWidth, innerHeight) < 600 });
    scene.theme(root.dataset.theme);
    size();
    window.clanScene = scene;
  } catch (error) { console.warn('Сцена не запустилась, показан план:', error.message); goStill(); }
}
calm.addEventListener('change', () => { if (calm.matches && !still) goStill(); });
canvas.addEventListener('webglcontextlost', () => goStill());
addEventListener('scroll', ask, { passive: true });
addEventListener('resize', size);
