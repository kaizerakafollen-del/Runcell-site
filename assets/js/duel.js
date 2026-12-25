/* Видео в блоке «Соревнуйся со всем городом» (#events): без звука, по кругу.
   Файл загружается, когда блок подходит к экрану, и играет, пока его видно.
   При «уменьшении движения» остаётся кадр, видео включает кнопка. */
(function () {
  'use strict';

  const box = document.querySelector('.duel');
  if (!box) return;
  const video = box.querySelector('video'), button = box.querySelector('button');
  let stopped = matchMedia('(prefers-reduced-motion: reduce)').matches, visible = false;

  function sync() {
    const on = visible && !stopped;
    if (on && !video.src) video.src = matchMedia('(max-width: 760px)').matches ? video.dataset.phone : video.dataset.wide;
    if (on) video.play().catch(() => {}); else video.pause();
    button.setAttribute('aria-label', stopped ? button.dataset.play : button.dataset.pause);
    button.classList.toggle('is-paused', stopped);
  }

  button.hidden = false;
  button.addEventListener('click', () => { stopped = !stopped; sync(); });
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; sync(); }, { rootMargin: '30% 0px' }).observe(box);
  sync();
})();
