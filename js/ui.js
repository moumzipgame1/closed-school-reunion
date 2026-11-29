/* 《폐교 동창회》 화면 */
(function () {
  'use strict';
  var S = window.STORY, $ = function (id) { return document.getElementById(id); };
  var g = null, logCh = null, justSeen = null, holdNext = false, held = null, waiting = false, typing = null, toastTimer = null;
  var CIRCLE = '<svg class="circ" viewBox="0 0 32 32" aria-hidden="true"><path d="M17 4.5c-6.8-.6-12.4 4.3-12.5 10.9-.1 6.4 5 11.6 11.4 11.6 6.3 0 11.3-5 11.1-11.2C26.8 9.6 22.7 5.6 16 5.3"/></svg>';
  var CH_NO = ['', '1장', '2장', '3장', '4장', '5장', '6장', '7장', ''];
  var LS = {
    get: function (k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
    del: function (k) { try { localStorage.removeItem(k); } catch (e) {} }
  };
  var SAVE = 'csr.save', DEX = 'csr.dex', TAP = 'csr.tapHint';

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function md(s) {
    return esc(s).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\*([^*]+)\*/g, '<em>$1</em>').replace(/\n/g, '<br>');
  }
  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function show(id) {
    ['title', 'play', 'card', 'mono', 'ending'].forEach(function (s) { $(s).hidden = s !== id && !(id === 'card' && s === 'play'); });
  }
  function dex() { return LS.get(DEX) || []; }

  /* ───────── 그림 ───────── */
  function webURL(id) { return 'assets/img/web/' + S.images[id].file.replace(/\.png$/, '.webp'); }
  function pngURL(id) { return 'assets/img/' + S.images[id].file; }
  // 미리 받기: 받은 그림은 여기 붙잡아 두어 브라우저가 버리지 않게 한다
  var cache = {};
  function preload(id) {
    if (!id || cache[id] || !S.images[id]) return;
    var im = new Image();
    im.decoding = 'async';
    im.onerror = function () { if (im.src.indexOf('/web/') >= 0) im.src = pngURL(id); };
    im.src = webURL(id);
    cache[id] = im;
  }
  // 챕터마다 쓰이는 그림 목록 (장면 그림 + 조사 중 바뀌는 그림)
  var chapterImgs = {};
  S.scenes.forEach(function (sc) {
    var list = chapterImgs[sc.ch] = chapterImgs[sc.ch] || [];
    JSON.stringify(sc.steps).replace(/"(?:t":"img","id|img)":"(s\d\d)"/g, function (_, id) { if (list.indexOf(id) < 0) list.push(id); });
  });
  function preloadAround(ch) {
    (chapterImgs[ch] || []).forEach(preload);
    (chapterImgs[ch + 1] || []).slice(0, 3).forEach(preload);
    if (ch >= 7) (chapterImgs[8] || []).forEach(preload); // 마지막 장에서는 엔딩 그림까지
  }
  function setImage(img) {
    var frame = $('frame'), im = $('scImg'), ph = $('ph'), ov = $('overlay');
    ov.innerHTML = '';
    if (!img || !img.id) { frame.classList.add('empty'); im.removeAttribute('src'); ph.hidden = true; return; }
    frame.classList.remove('empty');
    frame.dataset.img = img.id;
    var info = S.images[img.id];
    ph.querySelector('.ph-label').textContent = info.label;
    ph.querySelector('.ph-file').textContent = info.file;
    preload(img.id);
    var url = cache[img.id].src;
    if (cache[img.id].complete && cache[img.id].naturalWidth) { ph.hidden = true; im.hidden = false; }
    else { ph.hidden = false; im.hidden = true; }
    im.onload = function () { ph.hidden = true; im.hidden = false; };
    im.onerror = function () {
      if (im.src.indexOf('/web/') >= 0) { im.src = pngURL(img.id); return; }
      ph.hidden = false; im.hidden = true;
    };
    if (im.src !== url) im.src = url;
    if (img.overlay) {
      var box = el('div', 'chalk');
      S.overlays[img.overlay].forEach(function (t, i) { box.appendChild(el('p', i ? 'chalk-2' : 'chalk-1', esc(t))); });
      ov.appendChild(box);
    }
  }
  function iconHTML(key) {
    var info = S.images[key];
    return '<span class="icon"><img src="' + webURL(key) + '" alt="" onerror="if(this.src.indexOf(\'/web/\')>=0){this.src=\'' + pngURL(key) + '\'}else{this.remove()}"><span class="icon-ph">' + esc(info.label.slice(0, 2)) + '</span></span>';
  }
  var counterTimer = null;
  function setTone(t) {
    document.body.classList.remove('tone-sepia', 'tone-tape', 'tone-gray');
    if (t) document.body.classList.add('tone-' + t);
    var c = $('counter');
    clearInterval(counterTimer);
    c.hidden = t !== 'tape';
    if (t === 'tape') {
      var n = 0;
      counterTimer = setInterval(function () { n = (n + 1) % 1000; c.textContent = ('00' + n).slice(-3); }, 400);
    }
  }

  function flicker() {
    var f = $('frame');
    f.classList.remove('flicker'); void f.offsetWidth; f.classList.add('flicker');
  }

  /* ───────── 대사 ───────── */
  function lineEl(l) {
    switch (l.t) {
      case 's': return el('p', 'ln s', '<span class="who">' + esc(l.who) + '</span><span class="say">' + md(l.x) + '</span>');
      case 'i': return el('p', 'ln i', md(l.x));
      case 'x': return el('p', 'ln x', (l.label ? '<b class="lab">' + esc(l.label) + '</b> ' : '') + md(l.x));
      case 'sys': return el('p', 'ln sys', esc(l.x));
      case 'doc':
        var d = el('div', 'doc' + (l.style ? ' doc-' + l.style : ''));
        l.lines.forEach(function (t) { d.appendChild(el('p', null, md(t))); });
        return d;
      default: return el('p', 'ln n', md(l.x));
    }
  }
  function nearBottom() { var p = $('paper'); return p.scrollTop + p.clientHeight >= p.scrollHeight - 160; }
  function addLine(l) {
    var log = $('log'), e = lineEl(l);
    log.appendChild(e);
    if (document.body.classList.contains('tone-tape') && l.t !== 'sys') typeOut(e);
    toBottom(); // '계속'을 누르면 늘 새 대사가 보이는 곳까지 내려간다
  }
  var followTimer = null;
  function toBottom() {
    $('newLine').hidden = true;
    var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    requestAnimationFrame(function () {
      var p = $('paper');
      // 1) 대사 칸 안에서 맨 아래로
      p.scrollTo({ top: p.scrollHeight, behavior: reduce ? 'auto' : 'smooth' });
    });
    // 2) 게임을 감싼 바깥 창이 따로 스크롤되는 경우(PC 미리보기 등): 대사 칸 스크롤이 끝난 뒤 바깥도 맞춘다
    clearTimeout(followTimer);
    followTimer = setTimeout(function () {
      var target = $('act').children.length ? $('act') : $('log').lastElementChild;
      if (target) target.scrollIntoView({ block: 'nearest', behavior: 'auto' });
    }, reduce ? 0 : 320);
  }


  $('paper').addEventListener('scroll', function () { if (nearBottom()) $('newLine').hidden = true; }, { passive: true });
  function typeOut(e) {
    var nodes = [], w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) nodes.push([w.currentNode, w.currentNode.nodeValue]);
    nodes.forEach(function (n) { n[0].nodeValue = ''; });
    var ni = 0, ci = 0;
    typing = {
      done: function () { nodes.forEach(function (n) { n[0].nodeValue = n[1]; }); clearInterval(typing.t); typing = null; }
    };
    typing.t = setInterval(function () {
      if (ni >= nodes.length) { typing.done(); return; }
      var n = nodes[ni]; ci++; n[0].nodeValue = n[1].slice(0, ci);
      if (ci >= n[1].length) { ni++; ci = 0; toBottom(); }
    }, 38);
  }
  var toastOpen = null;
  function toast(html, open) {
    var t = $('toast');
    t.innerHTML = html;
    t.classList.remove('on'); void t.offsetWidth; t.classList.add('on');
    t.classList.toggle('link', !!open);
    toastOpen = open || null;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('on'); toastOpen = null; }, open ? 2800 : 2200);
  }

  /* ───────── 진행 ───────── */
  var INTERACTIVE = { choice: 1, explore: 1, puzzle: 1, final: 1 };
  // 고른 것을 대사 칸에 한 줄 남기고, 곧바로 다음 선택이 오면 한 번 눌러야 보이게 한다
  function echo(label) { $('log').appendChild(el('p', 'ln picked', '▸ ' + md(label))); holdNext = true; }
  function pump() {
    $('act').innerHTML = ''; $('bHint').hidden = true;
    waiting = false;
    for (var guard = 0; guard < 5000; guard++) {
      var e = held || g.next();
      held = null;
      if (e.type === 'line') holdNext = false;
      // 선택 직후 대사 없이 곧바로 다음 선택이 오면, 한 번 눌러야 나타나게 잠깐 멈춘다
      if (holdNext && INTERACTIVE[e.type]) { holdNext = false; held = e; waiting = true; toBottom(); return; }
      if (e.type === 'scene' || e.type === 'chapter' || e.type === 'mono') holdNext = false;
      switch (e.type) {
        case 'scene':
          LS.set(SAVE, g.save());
          preloadAround(e.ch);
          $('frame').classList.remove('flicker'); // 정전으로 어두워진 화면은 장면이 바뀌면 돌아온다
          setImage(e.img); setTone(e.tone);
          if (e.ch <= 7) { $('chNum').textContent = CH_NO[e.ch]; $('chTitle').textContent = chapterTitle(e.ch); }
          // 대사 칸은 챕터가 바뀔 때만 비우고, 챕터 안의 장면 전환은 구분선으로 표시한다
          if (e.ch !== logCh) { $('log').innerHTML = ''; logCh = e.ch; }
          else if ($('log').lastElementChild && !$('log').lastElementChild.classList.contains('scene-break')) {
            $('log').appendChild(el('hr', 'scene-break'));
          }
          continue;
        case 'img': setImage(e.img); continue;
        case 'tone': setTone(e.tone); continue;
        case 'fx': flicker(); continue;
        case 'bag': case 'examined': continue;
        case 'clue': toast('〈' + esc(e.name) + '〉 회수됨', 'note'); continue;
        case 'item': toast('가방에 넣었다 · ' + esc(e.name), 'bag'); continue;
        case 'examine': justSeen = e.id; $('log').appendChild(el('p', 'ln exhead', '○ ' + esc(e.label))); continue;
        case 'chapter': return chapterCard(e);
        case 'line':
          addLine(e.line); waiting = true;
          // 처음 하는 사람에게만, 첫 대사 밑에 한 번
          if (!LS.get(TAP)) $('log').appendChild(el('p', 'tap-hint', '화면을 누르면 넘어갑니다'));
          return;
        case 'choice': return renderChoice(e);
        case 'explore': return renderExplore(e);
        case 'puzzle': return renderPuzzle(e);
        case 'final': return renderFinal(e);
        case 'mono': return renderMono(e);
        case 'ending': return renderEnding(e);
        case 'end': LS.del(SAVE); return toTitle();
      }
    }
  }
  function chapterTitle(n) {
    for (var i = 0; i < S.scenes.length; i++) {
      var c = S.scenes[i].steps[0];
      if (S.scenes[i].ch === n && c && c.t === 'chapter') return c.title;
    }
    return '';
  }
  var lastTap = 0;
  function tooFast() { var n = Date.now(); if (n - lastTap < 200) return true; lastTap = n; return false; }
  function advance() {
    if (tooFast()) return; // 빠르게 두 번 눌러도 한 줄만 넘어간다
    if (typing) { typing.done(); return; }
    if (waiting) {
      var h = document.querySelector('.tap-hint');
      if (h) { h.remove(); LS.set(TAP, 1); }
      $('newLine').hidden = true; pump();
    }
  }

  function rowButton(label, cls, onClick, extra) {
    var b = el('button', 'row ' + (cls || ''), '<span class="row-t">' + md(label) + '</span>' + (extra || ''));
    b.addEventListener('click', onClick);
    return b;
  }
  function act() { return $('act'); }

  function renderChoice(e) {
    var box = el('div', 'ledger choices');
    e.opts.forEach(function (o, i) { box.appendChild(rowButton(o.label, '', function () {
      echo(o.label);
      g.choose(i); pump();
    })); });
    act().appendChild(box); focusFirst(box);
  }

  function renderExplore(e) {
    var box = el('div', 'ledger explore');
    box.appendChild(el('p', 'ledger-head', '살펴볼 곳'));
    e.points.forEach(function (p) {
      box.appendChild(rowButton(p.label, p.seen ? 'seen' : '', function () { g.examine(p.id); pump(); },
        '<span class="mark' + (p.id === justSeen ? ' draw' : '') + '" aria-label="' + (p.seen ? '살펴봄' : '') + '">' + (p.seen ? CIRCLE : '') + '</span>'));
    });
    act().appendChild(box);
    justSeen = null;
    var go = el('button', 'go' + (e.canLeave ? '' : ' off'), esc(e.exit));
    go.addEventListener('click', function () {
      if (g.leave()) { if (e.exit !== '다음으로') echo(e.exit); pump(); } else toast('아직 살펴볼 곳이 남았다.');
    });
    act().appendChild(go);
    focusFirst(box);
  }
  function focusFirst(box) { var b = box.querySelector('button:not(.seen)') || box.querySelector('button'); if (b) b.focus({ preventScroll: true }); scrollAct(); }
  function scrollAct() { toBottom(); }

  /* ───────── 퍼즐 ───────── */
  function puzzleShell(p) {
    var box = el('div', 'puzzle');
    box.appendChild(el('p', 'pz-title', esc(p.title)));
    if (p.prompt) box.appendChild(el('p', 'pz-prompt', md(p.prompt)));
    if (p.hints) {
      $('bHint').hidden = false;
      $('bHint').textContent = '힌트 ' + (g.st.hints[p.id] || 0) + '/3';
    }
    var tools = el('div', 'pz-tools');
    var seenB = el('button', 'link', '살펴본 곳 다시 보기');
    seenB.addEventListener('click', function () { openNote('seen'); });
    tools.appendChild(seenB);
    var clueB = el('button', 'link', '단서 수첩 보기');
    clueB.addEventListener('click', function () { openNote('clues'); });
    tools.appendChild(clueB);
    box.appendChild(tools);
    act().appendChild(box);
    return box;
  }
  function submit(v) {
    var r = g.answer(v);
    var box = act().querySelector('.puzzle');
    if (r && !r.ok && box) { box.classList.add('shake'); setTimeout(pump, 280); }
    else pump();
  }

  function renderPuzzle(e) {
    var p = e.p, box = puzzleShell(p);
    var body = el('div', 'pz-body');
    box.insertBefore(body, box.querySelector('.pz-tools'));
    ({ code: pzCode, pick: pzPick, multi: pzMulti, order: pzOrder, assemble: pzAssemble, buttons: pzButtons, useItem: pzUse })[p.kind](p, body, e);
    scrollAct();
  }
  function pzCode(p, body) {
    var val = '';
    var slots = el('div', 'slots');
    function draw() { slots.innerHTML = ''; for (var i = 0; i < p.len; i++) slots.appendChild(el('span', 'slot' + (i === val.length ? ' cur' : ''), esc(val[i] || ''))); }
    draw();
    body.appendChild(slots);
    var pad = el('div', 'pad' + (p.keys.length <= 5 ? ' pad-5' : ''));
    p.keys.split('').forEach(function (k) {
      var b = el('button', 'key', k);
      b.addEventListener('click', function () { if (val.length < p.len) { val += k; draw(); } });
      pad.appendChild(b);
    });
    body.appendChild(pad);
    var row = el('div', 'pz-row');
    var del = el('button', 'go ghost', '지우기'); del.addEventListener('click', function () { val = ''; draw(); });
    var okb = el('button', 'go', '확인'); okb.addEventListener('click', function () { if (val.length === p.len) submit(val); else toast(p.len + '자리를 모두 넣는다.'); });
    row.appendChild(del); row.appendChild(okb); body.appendChild(row);
  }
  function pzPick(p, body) {
    // 한 번 눌러 바로 제출되지 않게: 고른 뒤 '확인'을 눌러야 답이 된다
    var sel = -1;
    var box = el('div', 'ledger picks ' + (p.style === 'names' ? 'names' : p.style === 'cards' ? 'cards' : 'choices'));
    var okb = el('button', 'go off', '고른 것으로 확인');
    p.options.forEach(function (o, i) {
      var b = rowButton(o, '', function () {
        sel = i;
        box.querySelectorAll('.row').forEach(function (r, j) {
          r.classList.toggle('on', j === i); r.setAttribute('aria-pressed', j === i);
          r.querySelector('.mark').textContent = j === i ? '✓' : '';
        });
        okb.classList.remove('off');
      }, '<span class="mark"></span>');
      b.setAttribute('aria-pressed', 'false');
      box.appendChild(b);
    });
    body.appendChild(box);
    if (p.oneShot) body.appendChild(el('p', 'pz-note', '한 번만 고를 수 있다.'));
    okb.addEventListener('click', function () { if (sel >= 0) { echo(p.options[sel]); submit(sel); } else toast('먼저 하나를 고른다.'); });
    body.appendChild(okb);
  }
  function pzMulti(p, body) {
    var t = el('table', 'alibi');
    p.table.forEach(function (r, ri) {
      var tr = el('tr');
      r.forEach(function (c) { tr.appendChild(el(ri ? 'td' : 'th', null, esc(c))); });
      t.appendChild(tr);
    });
    body.appendChild(el('div', 'doc doc-table')).appendChild(t);
    var sel = [];
    var box = el('div', 'ledger toggles');
    p.options.forEach(function (o, i) {
      var b = rowButton(o, '', function () {
        var k = sel.indexOf(i); if (k < 0) sel.push(i); else sel.splice(k, 1);
        b.classList.toggle('on', k < 0); b.setAttribute('aria-pressed', k < 0);
        b.querySelector('.mark').textContent = k < 0 ? '✓' : '';
      }, '<span class="mark"></span>');
      b.setAttribute('aria-pressed', 'false');
      box.appendChild(b);
    });
    body.appendChild(box);
    var okb = el('button', 'go', '고른 사람으로 확인');
    okb.addEventListener('click', function () { if (sel.length) { echo(sel.slice().sort().map(function (i) { return p.options[i]; }).join(', ')); submit(sel); } else toast('한 명 이상 고른다.'); });
    body.appendChild(okb);
  }
  function pzOrder(p, body) {
    var seq = [];
    var line = el('div', 'tape-seq'), pool = el('div', 'frags');
    function draw() {
      line.innerHTML = '';
      for (var i = 0; i < p.frags.length; i++) line.appendChild(el('span', 'slot wide', esc(seq[i] || '')));
      pool.innerHTML = '';
      p.shuffle.forEach(function (k) {
        var f = p.frags.filter(function (x) { return x.key === k; })[0];
        var used = seq.indexOf(k) >= 0;
        var b = el('button', 'frag' + (used ? ' used' : ''), '<b>조각 ' + esc(k) + '</b><span>' + md(f.text) + '</span>');
        b.disabled = used;
        b.addEventListener('click', function () { seq.push(k); draw(); });
        pool.appendChild(b);
      });
    }
    draw();
    body.appendChild(pool); body.appendChild(line);
    var row = el('div', 'pz-row');
    var re = el('button', 'go ghost', '처음부터'); re.addEventListener('click', function () { seq = []; draw(); });
    var okb = el('button', 'go', '이어서 듣는다'); okb.addEventListener('click', function () { if (seq.length === p.frags.length) submit(seq); else toast('네 조각을 모두 잇는다.'); });
    row.appendChild(re); row.appendChild(okb); body.appendChild(row);
  }
  function pzAssemble(p, body) {
    var turned = false;
    var desk = el('div', 'desk');
    var top = el('div', 'scrap scrap-top', '<p>' + md(p.top) + '</p>');
    var bot = el('div', 'scrap scrap-bottom flipped', p.bottom.map(function (t) { return '<p>' + md(t) + '</p>'; }).join(''));
    desk.appendChild(top); desk.appendChild(bot);
    body.appendChild(desk);
    var row = el('div', 'pz-row');
    var rot = el('button', 'go ghost', '아래 조각을 돌린다');
    rot.addEventListener('click', function () { turned = !turned; bot.classList.toggle('flipped', !turned); });
    var join = el('button', 'go', '두 조각을 붙인다');
    join.addEventListener('click', function () { submit(turned ? 'ok' : 'bad'); });
    row.appendChild(rot); row.appendChild(join); body.appendChild(row);
  }
  function pzButtons(p, body, e) {
    var box = el('div', 'remote');
    p.buttons.forEach(function (b, i) {
      var pressed = e.pressed.indexOf(i) >= 0;
      var btn = el('button', 'rbtn' + (pressed ? ' pressed' : ''), '<span class="dot"></span>' + esc(b.label));
      btn.addEventListener('click', function () { submit(i); });
      box.appendChild(btn);
    });
    body.appendChild(box);
  }
  function pzUse(p, body) {
    var box = el('div', 'ledger');
    g.st.itemOrder.forEach(function (id) {
      var it = S.items[id];
      box.appendChild(rowButton(it.name, 'with-icon', function () { submit(id); }, iconHTML(it.icon)));
    });
    body.appendChild(el('p', 'pz-prompt', '가방에서 쓸 물건을 고른다. — ' + esc(p.label)));
    body.appendChild(box);
  }

  function renderFinal(e) {
    var box = el('div', 'ledger final');
    e.opts.forEach(function (o, i) {
      var cls = o.open ? '' : 'locked';
      var extra = o.open ? '' : '<span class="why">' + (o.lock ? md(o.lock) : '') + '</span>';
      var b = rowButton(o.label, cls, function () { if (g.choose(i)) pump(); else toast('지금은 고를 수 없다.'); }, extra);
      if (!o.open) b.setAttribute('aria-disabled', 'true');
      box.appendChild(b);
    });
    act().appendChild(box); scrollAct();
  }

  /* ───────── 장 제목 · 독백 · 엔딩 ───────── */
  function chapterCard(e) {
    $('cardNo').textContent = CH_NO[e.n];
    $('cardTitle').textContent = e.title;
    $('chNum').textContent = CH_NO[e.n]; $('chTitle').textContent = e.title;
    var c = $('card'); c.hidden = false; c.classList.remove('out');
    var go = function () { c.removeEventListener('click', go); document.removeEventListener('keydown', key); c.classList.add('out'); setTimeout(function () { c.hidden = true; pump(); }, 350); };
    var key = function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); go(); } };
    setTimeout(function () { c.addEventListener('click', go); document.addEventListener('keydown', key); }, 300);
  }
  function renderMono(e) {
    var body = $('monoBody'), btn = $('monoNext'), i = 0;
    body.innerHTML = '';
    show('mono');
    $('mono').classList.toggle('is-ending', e.ending);
    function step() {
      if (tooFast()) return;
      if (i < e.lines.length) {
        var p = el('p', i === 0 && e.first ? 'first' : null, md(e.lines[i]));
        body.appendChild(p); p.scrollIntoView({ block: 'end', behavior: 'smooth' });
        i++;
        // 중간 줄은 화면을 눌러 넘기고, 마지막 줄에서만 버튼을 보인다
        btn.textContent = e.ending ? '계속' : '다음 장으로';
        btn.hidden = i < e.lines.length;
        return;
      }
      btn.onclick = null; $('mono').onclick = null;
      show('play'); pump();
    }
    $('mono').onclick = function (ev) { if (ev.target === btn || !ev.target.closest('button')) step(); };
    btn.onclick = null;
    step();
    btn.focus({ preventScroll: true });
  }
  function renderEnding(e) {
    var d = dex(); if (d.indexOf(e.id) < 0) { d.push(e.id); LS.set(DEX, d); }
    LS.del(SAVE);
    $('endCode').textContent = e.id === 'H' ? '숨김 엔딩' : '엔딩 ' + e.id.slice(1);
    $('endTitle').textContent = '「' + e.info.title + '」';
    $('endLine').textContent = e.info.line;
    show('ending');
  }

  /* ───────── 패널: 가방 · 수첩 · 도감 · 메뉴 ───────── */
  var panelBack = null;
  function openPanel(title, tabs, active, render) {
    $('panelTitle').textContent = title;
    var tb = $('panelTabs'); tb.innerHTML = '';
    (tabs || []).forEach(function (t) {
      var b = el('button', 'tab' + (t[0] === active ? ' on' : ''), esc(t[1]));
      b.setAttribute('aria-pressed', t[0] === active);
      b.addEventListener('click', function () { openPanel(title, tabs, t[0], render); });
      tb.appendChild(b);
    });
    tb.hidden = !tabs;
    var body = $('panelBody'); body.innerHTML = '';
    render(body, active);
    $('panel').hidden = false;
    panelBack = document.activeElement;
    $('panelClose').focus({ preventScroll: true });
  }
  function closePanel() { $('panel').hidden = true; if (panelBack) panelBack.focus({ preventScroll: true }); }

  function openBag(sel) {
    openPanel('가방', null, null, function (body) {
      var ids = g.st.itemOrder;
      if (!ids.length) { body.appendChild(el('p', 'empty', '아직 가방에 넣은 것이 없다.')); return; }
      var list = el('div', 'bag');
      ids.forEach(function (id) {
        var it = S.items[id];
        var b = el('button', 'bag-item' + (id === sel ? ' on' : ''), iconHTML(it.icon) + '<span>' + esc(it.name) + '</span>');
        b.addEventListener('click', function () { openBag(id); });
        list.appendChild(b);
      });
      body.appendChild(list);
      var cur = sel || ids[ids.length - 1];
      var it = S.items[cur], det = el('div', 'bag-detail');
      det.appendChild(el('h3', null, esc(it.name)));
      if (it.desc) det.appendChild(el('p', null, md(it.desc)));
      if (it.doc) { var d = el('div', 'doc'); it.doc.forEach(function (t) { d.appendChild(el('p', null, md(t))); }); det.appendChild(d); }
      if (it.view === 'attendance') det.appendChild(attendanceView());
      if (cur === 'cassette') {
        if (g.canFlip()) {
          var fb = el('button', 'go ghost', esc(it.flip.label));
          fb.addEventListener('click', function () {
            g.flip().forEach(function (ev) { if (ev.type === 'clue') toast('〈' + esc(ev.name) + '〉 회수됨'); });
            openBag('cassette');
          });
          det.appendChild(fb);
        } else if (g.st.k.K14) {
          var f = it.flip.steps[0];
          det.appendChild(el('p', 'flipnote', '<b>' + esc(f.label) + '</b> ' + md(f.x)));
        }
      }
      body.appendChild(det);
    });
  }
  function attendanceView() {
    var shown = g.index[g.scene.id] > g.index['1-5'];
    var t = el('table', 'att');
    t.appendChild(el('caption', null, '2006학년도 3학년 1반'));
    S.names.forEach(function (n, i) {
      if (i === 14 && !shown) return;
      var tr = el('tr', i === 14 ? 'r15' : null);
      tr.appendChild(el('td', 'no', String(i + 1)));
      tr.appendChild(el('td', 'nm', esc(n)));
      var note = '';
      if (i === 14 && g.st.k.K3) note = '<span class="tape"></span><span class="redpen">' + esc(S.attendanceMark.k3) + '</span>';
      tr.appendChild(el('td', 'mk', note));
      t.appendChild(tr);
    });
    return t;
  }
  function openNote(tab) {
    openPanel('수첩', [['clues', '단서'], ['seen', '살펴본 곳']], tab || 'clues', function (body, active) {
      if (active === 'clues') {
        var keys = Object.keys(S.clues).filter(function (k) { return g.st.k[k]; });
        if (!keys.length) { body.appendChild(el('p', 'empty', '아직 적어 둔 단서가 없다.')); return; }
        var ul = el('ul', 'clues');
        keys.forEach(function (k) {
          var li = el('li', null, '<b>' + esc(S.clues[k].name) + '</b>' + (g.st.kd[k] && g.st.kd[k] !== S.clues[k].name ? '<span>' + md(g.st.kd[k]) + '</span>' : ''));
          ul.appendChild(li);
        });
        body.appendChild(ul);
      } else {
        var ids = Object.keys(g.st.seen).filter(function (id) { return g.points[id]; });
        var cur = ids.filter(function (id) { return chapterOfPoint(id) === g.st.ch; });
        if (!cur.length) { body.appendChild(el('p', 'empty', '이 장에서 살펴본 곳이 아직 없다.')); return; }
        cur.forEach(function (id) {
          var p = g.points[id], sec = el('section', 'seen-pt');
          sec.appendChild(el('h3', null, '○ ' + esc(p.label)));
          flatLines(p.steps).forEach(function (l) { sec.appendChild(lineEl(l)); });
          body.appendChild(sec);
        });
      }
    });
  }
  var pointCh = null;
  function chapterOfPoint(id) {
    if (!pointCh) {
      pointCh = {};
      S.scenes.forEach(function (sc) { JSON.stringify(sc.steps).replace(/"id":"([^"]+)","label"/g, function (_, pid) { pointCh[pid] = sc.ch; }); });
    }
    return pointCh[id];
  }
  function flatLines(steps) {
    var out = [];
    steps.forEach(function (s) {
      if (/^(n|s|i|x|doc)$/.test(s.t)) out.push(s);
      if (s.t === 'if') out = out.concat(flatLines(Game.evalCond(s.c, g.st) ? s.then : s.else));
    });
    return out;
  }
  function openDex() {
    openPanel('엔딩 도감', null, null, function (body) {
      var d = dex();
      var four = ['E1', 'E2', 'E3', 'E4'];
      var gotFour = four.filter(function (k) { return d.indexOf(k) >= 0; }).length;
      var gotHidden = d.indexOf('H') >= 0;
      // 숨김 엔딩 칸은 네 엔딩을 다 봤거나, 숨김 엔딩을 먼저 본 경우에만 생긴다
      var showFifth = gotHidden || gotFour === 4;
      var keys = showFifth ? four.concat('H') : four;
      var grid = el('div', 'dex');
      keys.forEach(function (k) {
        var got = d.indexOf(k) >= 0, info = S.endings[k];
        var c = el('div', 'dex-cell' + (got ? ' got' : '') + (k === 'H' ? ' fifth' : ''));
        if (got) c.innerHTML = iconlessEnd(k) + '<b>「' + esc(info.title) + '」</b><span>' + esc(info.line) + '</span>';
        else if (k === 'H') c.innerHTML = '<span class="code">？</span><b>？？？</b><span class="none">한 칸이 더 있었다.</span>';
        else c.innerHTML = '<span class="code">' + esc(k) + '</span><span class="none">아직 보지 못한 엔딩</span>';
        grid.appendChild(c);
      });
      body.appendChild(grid);
      body.appendChild(el('p', 'dex-count', (gotFour + (gotHidden ? 1 : 0)) + ' / ' + keys.length));
    });
  }
  function iconlessEnd(k) { return '<span class="code">' + (k === 'H' ? '숨김' : esc(k)) + '</span>'; }
  function openMenu() {
    openPanel('메뉴', null, null, function (body) {
      var box = el('div', 'ledger');
      box.appendChild(rowButton('계속하기', '', closePanel));
      box.appendChild(rowButton('엔딩 도감', '', openDex));
      box.appendChild(rowButton('처음 화면으로 (지금 장면의 처음부터 이어할 수 있다)', '', function () { closePanel(); toTitle(); }));
      body.appendChild(box);
    });
  }

  /* ───────── 시작 화면 ───────── */
  function toTitle() {
    setTone(null);
    show('title');
    $('tContinue').hidden = !LS.get(SAVE);
    $('titleMark').hidden = dex().indexOf('H') < 0;
    var ti = $('titleImg');
    ti.onload = function () { ti.hidden = false; };
    ti.onerror = function () { if (ti.src.indexOf('/web/') >= 0) ti.src = 'assets/img/ui_title_board.png'; else ti.hidden = true; };
    ti.src = 'assets/img/web/ui_title_board.webp';
    preloadAround(1);
    if (window.ReunionCounter.enabled) {
      window.ReunionCounter.get().then(function (n) {
        if (typeof n === 'number' && n > 0) { $('tCount').hidden = false; $('tCount').textContent = '지금까지 열린 동창회 ' + n.toLocaleString('ko-KR') + '번'; }
      });
    }
  }
  function start(cp) {
    g = new Game(S);
    logCh = null;
    if (cp) g.load(cp); else { g.newGame(); window.ReunionCounter.add(); }
    show('play');
    pump();
  }

  $('tStart').addEventListener('click', function () {
    if (LS.get(SAVE) && !confirmNew()) return;
    start(null);
  });
  var confirmTimer;
  function confirmNew() {
    var b = $('tStart');
    if (b.dataset.confirm) { clearTimeout(confirmTimer); delete b.dataset.confirm; b.textContent = '시작하기'; return true; }
    b.dataset.confirm = '1';
    b.textContent = '처음부터 다시 시작하기 (이어하던 기록은 지워진다)';
    clearTimeout(confirmTimer);
    confirmTimer = setTimeout(function () { delete b.dataset.confirm; b.textContent = '시작하기'; }, 4000);
    return false;
  }
  $('tContinue').addEventListener('click', function () { var cp = LS.get(SAVE); if (cp) start(cp); });
  $('tDex').addEventListener('click', function () { openDex(); });
  $('eDex').addEventListener('click', openDex);
  $('eTitle').addEventListener('click', toTitle);
  $('bBag').addEventListener('click', function () { openBag(); });
  $('bNote').addEventListener('click', function () { openNote(); });
  $('bMenu').addEventListener('click', openMenu);
  $('bHint').addEventListener('click', function () {
    var hs = g.hint() || [];
    var p = g.wait && g.wait.step;
    $('bHint').textContent = '힌트 ' + hs.length + '/3';
    openPanel('힌트', null, null, function (body) {
      var ol = el('ol', 'hints');
      hs.forEach(function (h) { ol.appendChild(el('li', null, md(h))); });
      body.appendChild(ol);
      if (hs.length < 3) body.appendChild(el('p', 'empty', '힌트 버튼을 다시 누르면 다음 힌트가 열린다.'));
    });
  });
  $('panelClose').addEventListener('click', closePanel);
  $('panel').addEventListener('click', function (e) { if (e.target === $('panel')) closePanel(); });
  $('newLine').addEventListener('click', toBottom);
  $('toast').addEventListener('click', function () {
    if (!toastOpen || !g || $('play').hidden) return;
    var o = toastOpen; $('toast').classList.remove('on'); toastOpen = null;
    if (o === 'note') openNote('clues'); else openBag();
  });
  // 대사 칸 아래 빈 곳까지 눌러서 넘길 수 있게 (선택지·퍼즐 버튼은 제외)
  $('paper').addEventListener('click', function (ev) {
    // 방금 누른 선택지·퍼즐 버튼은 화면에서 사라진 뒤에도 클릭이 여기까지 올라온다: 그건 넘기기가 아니다
    if (!ev.target.isConnected || ev.target.closest('.act, .newline')) return;
    advance();
  });
  $('stage').addEventListener('click', advance);
  document.addEventListener('keydown', function (e) {
    if (!$('panel').hidden) { if (e.key === 'Escape') closePanel(); return; }
    if ($('play').hidden || !$('card').hidden) return;
    if ((e.key === 'Enter' || e.key === ' ') && (waiting || typing) && !(e.target.closest && e.target.closest('.act'))) { e.preventDefault(); advance(); }
  });

  window.__csr = { get game() { return g; }, start: start, pump: pump };
  toTitle();
})();
