/* =========================================================================
   phone.js — живое демо в iPhone (_includes/phone.html, _data/phone.yml).

   Сцены идут по кругу, пока блок виден. Нажатие на пункт списка включает
   его сцену, кнопка под списком останавливает показ. Высокие снимки сами
   прокручиваются внутри экрана. При «уменьшении движения» показ не
   запускается, экран меняется только по нажатию.
   ========================================================================= */
(function () {
  'use strict';

  const section = document.getElementById('app');
  const data = document.getElementById('phone-data');
  if (!section || !data) return;

  const scenes = JSON.parse(data.textContent);
  const screen = section.querySelector('.iphone-screen');
  const tap = section.querySelector('.iphone-tap');
  const items = [...section.querySelectorAll('.phone-steps li')];
  const pause = section.querySelector('.phone-pause');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let shown = screen.querySelector('img');
  const alt = shown.alt;
  let scene = 0, frame = 0, timer = 0, visible = false, stopped = calm.matches, ticket = 0;

  const url = f => '/shots/' + f.src + '.webp';
  const preload = n => scenes[n % scenes.length].forEach(f => { new Image().src = url(f); });

  async function show(f) {
    const mine = ++ticket;
    const img = new Image();
    img.alt = alt;
    img.src = url(f);
    try { await img.decode(); } catch (e) { return false; }
    if (mine !== ticket) return false;
    screen.insertBefore(img, tap);
    const old = shown;
    shown = img;
    img.getBoundingClientRect();           // чтобы сработал плавный переход
    img.classList.add('is-on');
    // Снимок выше экрана: прокручиваем его, как пальцем.
    const extra = img.offsetHeight - screen.clientHeight;
    if (extra > 20 && !calm.matches) {
      img.style.transition = 'opacity .45s, translate ' + (f.ms - 1500) + 'ms cubic-bezier(.45,0,.2,1) 900ms';
      img.style.translate = '0 ' + -extra + 'px';
    }
    setTimeout(() => old.remove(), 500);
    return true;
  }

  function mark() {
    const total = scenes[scene].reduce((sum, f) => sum + f.ms, 0);
    items.forEach((li, n) => {
      li.classList.remove('is-on', 'is-timed');
      if (n !== scene) { li.firstElementChild.removeAttribute('aria-current'); return; }
      li.style.setProperty('--time', total + 'ms');
      li.getBoundingClientRect();
      li.classList.add('is-on');
      li.classList.toggle('is-timed', !stopped);
      li.firstElementChild.setAttribute('aria-current', 'true');
    });
  }

  async function play() {
    clearTimeout(timer);
    const f = scenes[scene][frame];
    tap.classList.remove('is-on');
    if (frame === 0) mark();
    const ok = await show(f);
    if (!ok || stopped || !visible) return;
    if (f.tap) {
      tap.style.left = f.tap[0] + '%';
      tap.style.top = f.tap[1] + '%';
      timer = setTimeout(() => tap.classList.add('is-on'), f.ms - 800);
    }
    const last = frame === scenes[scene].length - 1;
    const wait = f.ms;
    const go = () => {
      if (last) { scene = (scene + 1) % scenes.length; frame = 0; preload(scene + 1); } else frame++;
      play();
    };
    if (f.tap) {
      const first = timer;
      timer = setTimeout(go, wait);
      cancelTap = () => clearTimeout(first);
    } else timer = setTimeout(go, wait);
  }
  let cancelTap = () => {};
  function halt() { clearTimeout(timer); cancelTap(); ticket++; }

  function label() {
    const text = stopped ? pause.dataset.play : pause.dataset.pause;
    pause.textContent = text;
    pause.hidden = false;
  }

  items.forEach((li, n) => li.firstElementChild.addEventListener('click', () => {
    halt();
    scene = n;
    // Остановленный показ открывает сразу главный экран сцены.
    frame = stopped ? scenes[n].length - 1 : 0;
    if (stopped) { mark(); tap.classList.remove('is-on'); show(scenes[n][frame]); } else play();
  }));
  pause.addEventListener('click', () => {
    stopped = !stopped;
    halt();
    label();
    items[scene].classList.remove('is-timed');
    if (!stopped) { frame = 0; play(); }
  });

  label();
  new IntersectionObserver(([entry]) => {
    const now = entry.isIntersecting;
    if (now === visible) return;
    visible = now;
    if (stopped) return;
    if (visible) { preload(scene); frame = 0; play(); } else halt();
  }, { rootMargin: '-20% 0px' }).observe(section.querySelector('.iphone'));
})();
