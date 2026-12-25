/* Страница /merch: виды футболки и отправка заявки.

   Заявку принимает сервер Runcell (POST /merch/requests) и пересылает на
   почту поддержки. Если сервер недоступен, предлагаем готовое письмо с теми
   же данными, чтобы заявка не потерялась. */
(function () {
  'use strict';

  document.querySelectorAll('.tee').forEach(function (tee) {
    var img = tee.querySelector('.tee-stage img');
    var views = tee.querySelector('.tee-views');
    var buttons = Array.prototype.slice.call(views.querySelectorAll('button'));
    views.hidden = false;
    buttons.forEach(function (b) {
      b.addEventListener('click', function () {
        img.src = b.dataset.src;
        img.alt = b.dataset.alt;
        buttons.forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      });
    });
    // Остальные виды подгружаем при первом касании, чтобы смена была мгновенной.
    tee.addEventListener('pointerenter', function () {
      buttons.slice(1).forEach(function (b) { new Image().src = b.dataset.src; });
    }, { once: true });
  });

  var form = document.getElementById('requestForm');
  if (!form) return;
  var status = form.querySelector('.request-status');
  var submit = form.querySelector('[type="submit"]');
  var submitText = submit.textContent;

  document.querySelectorAll('[data-pick]').forEach(function (a) {
    a.addEventListener('click', function () { form.elements.product.value = a.dataset.pick; });
  });

  function read() {
    var e = form.elements;
    return {
      product: e.product.value, size: e.size.value, quantity: Number(e.quantity.value),
      name: e.name.value.trim(), contact: e.contact.value.trim(), comment: e.comment.value.trim(),
      lang: form.dataset.lang, consent: e.consent.checked, website: e.website.value
    };
  }

  function letterUrl(q) {
    var label = function (id) { return form.querySelector('label[for="' + id + '"]').textContent; };
    var legends = form.querySelectorAll('legend');
    var lines = [
      form.querySelector('[name="product"]:checked').dataset.title,
      legends[1].textContent + ': ' + q.size,
      label('rq-qty') + ': ' + q.quantity,
      label('rq-name') + ': ' + q.name,
      label('rq-contact') + ': ' + q.contact
    ];
    if (q.comment) lines.push('', q.comment);
    return 'mailto:runcell.support@gmail.com?subject=' + encodeURIComponent(status.dataset.subject) +
      '&body=' + encodeURIComponent(lines.join('\r\n'));
  }

  function show(kind, q) {
    var ok = kind === 'ok';
    var action = document.createElement(ok ? 'button' : 'a');
    var p = document.createElement('p');
    status.className = 'request-status is-' + (ok ? 'ok' : 'fail');
    p.textContent = status.dataset[kind];
    action.className = 'btn btn-ghost';
    if (ok) {
      action.type = 'button';
      action.textContent = status.dataset.again;
      action.addEventListener('click', function () {
        form.classList.remove('is-sent');
        status.replaceChildren();
        status.className = 'request-status';
        form.elements.size[0].focus();
      });
    } else {
      action.href = letterUrl(q);
      action.textContent = status.dataset.mail;
    }
    status.replaceChildren(p, action);
    status.focus();
  }

  // Адресов может быть несколько: следующий пробуем, только если до
  // предыдущего не удалось достучаться.
  function send(bases, body) {
    var stop = new AbortController();
    var timer = setTimeout(function () { stop.abort(); }, 15000);
    return fetch(bases[0] + '/merch/requests', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body, signal: stop.signal
    }).catch(function (err) {
      // По таймауту второй раз не шлём: первая заявка могла дойти.
      if (err.name === 'AbortError' || bases.length < 2) throw err;
      return send(bases.slice(1), body);
    }).finally(function () { clearTimeout(timer); });
  }

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    if (submit.disabled) return;
    var q = read();
    submit.disabled = true;
    submit.textContent = submit.dataset.busy;
    status.replaceChildren();
    status.className = 'request-status';
    send(form.dataset.api.split(' '), JSON.stringify(q)).then(function (res) {
      if (!res.ok) { show(res.status === 429 ? 'many' : 'fail', q); return; }
      show('ok', q);
      form.classList.add('is-sent');
      form.elements.comment.value = '';
    }).catch(function () { show('fail', q); }).finally(function () {
      submit.disabled = false;
      submit.textContent = submitText;
    });
  });
})();
