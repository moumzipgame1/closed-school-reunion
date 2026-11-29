/* 《폐교 동창회》 진행 엔진 — 화면(DOM)과 분리되어 있어 브라우저와 검증 스크립트 양쪽에서 돈다. */
(function (root) {
  'use strict';
  var clone = function (o) { return JSON.parse(JSON.stringify(o)); };

  function evalCond(c, st) {
    if (!c) return true;
    return c.split('|').some(function (or) {
      return or.split('&').every(function (t) {
        t = t.trim();
        var neg = t[0] === '!';
        if (neg) t = t.slice(1);
        var v;
        if (/^K\d+$/.test(t)) v = !!st.k[t];
        else if (t.indexOf('item:') === 0) v = !!st.items[t.slice(5)];
        else if (t.indexOf('f:') === 0) v = !!st.flags[t.slice(2)];
        else if (t.indexOf('seen:') === 0) v = !!st.seen[t.slice(5)];
        else throw new Error('알 수 없는 조건: ' + t);
        return neg ? !v : v;
      });
    });
  }

  function Game(story) {
    this.story = story;
    this.index = {};
    var self = this;
    story.scenes.forEach(function (s, i) { self.index[s.id] = i; });
    this.points = {}; // 조사 지점 id → {label, steps}
    this._walk(story.scenes);
  }

  Game.prototype._walk = function (scenes) {
    var self = this;
    function w(steps) {
      (steps || []).forEach(function (s) {
        if (s.t === 'explore') s.points.forEach(function (p) { self.points[p.id] = p; w(p.steps); });
        if (s.t === 'if') { w(s.then); w(s.else); }
        if (s.opts) s.opts.forEach(function (o) { w(o.steps); });
      });
    }
    scenes.forEach(function (s) { w(s.steps); });
  };

  Game.prototype.newGame = function () {
    this.st = { k: {}, kd: {}, items: {}, itemOrder: [], flags: {}, seen: {}, hints: {}, ch: 1, img: null, tone: null, act: null };
    this.ended = null;
    this.enter(this.story.scenes[0].id);
  };

  Game.prototype.save = function () { return clone(this.checkpoint); };

  Game.prototype.load = function (cp) {
    this.st = clone(cp.st);
    this.ended = null;
    this.enter(cp.scene);
  };

  Game.prototype.enter = function (id) {
    var sc = this.story.scenes[this.index[id]];
    if (!sc) throw new Error('없는 장면: ' + id);
    this.scene = sc;
    this.st.ch = sc.ch;
    this.stack = [{ steps: sc.steps, i: 0 }];
    this.wait = null;
    this.checkpoint = clone({ scene: id, st: this.st });
    this.queue = [{ type: 'scene', id: id, ch: sc.ch, img: this.st.img, tone: this.st.tone }];
  };

  /* 다음 사건을 돌려준다. 'line' 등은 화면이 보여 주고 다시 next()를 부른다.
     'choice' 'explore' 'puzzle' 'final'은 응답(choose/examine/leave/answer)이 올 때까지 같은 사건을 돌려준다. */
  Game.prototype.next = function () {
    if (this.queue.length) return this.queue.shift();
    if (this.wait) return this.view();
    if (this.ended) return { type: 'end', id: this.ended };
    for (var guard = 0; guard < 100000; guard++) {
      var fr = this.stack[this.stack.length - 1];
      if (!fr) {
        var nx = this.story.scenes[this.index[this.scene.id] + 1];
        if (this.scene.last || !nx) return { type: 'end', id: this.ended };
        this.enter(nx.id);
        return this.queue.shift();
      }
      if (fr.i >= fr.steps.length) { this.stack.pop(); continue; }
      var s = fr.steps[fr.i++];
      var e = this.exec(s, fr);
      if (e) return e;
    }
    throw new Error('진행이 멈추지 않음');
  };

  Game.prototype.push = function (steps) { if (steps && steps.length) this.stack.push({ steps: steps, i: 0 }); };

  Game.prototype.exec = function (s, fr) {
    var st = this.st, story = this.story;
    switch (s.t) {
      case 'n': case 's': case 'i': case 'x': case 'doc':
        return { type: 'line', line: s };
      case 'clue':
        if (st.k[s.k]) return null;
        st.k[s.k] = true; st.kd[s.k] = s.d;
        return { type: 'clue', k: s.k, name: story.clues[s.k].name };
      case 'item':
        if (!st.items[s.id]) { st.items[s.id] = true; st.itemOrder.push(s.id); }
        return { type: 'item', id: s.id, name: story.items[s.id].name };
      case 'drop':
        delete st.items[s.id];
        st.itemOrder = st.itemOrder.filter(function (x) { return x !== s.id; });
        return { type: 'bag' };
      case 'set': st.flags[s.f] = s.v; return null;
      case 'fx': return { type: 'fx', v: s.v };
      case 'img': st.img = { id: s.id, overlay: s.overlay || null }; return { type: 'img', img: st.img };
      case 'tone': st.tone = s.v; return { type: 'tone', tone: s.v };
      case 'if': this.push(evalCond(s.c, st) ? s.then : s.else); return null;
      case 'chapter': return { type: 'chapter', n: s.n, title: s.title };
      case 'mono':
        var lines = s.lines.slice();
        if (s.first) lines.unshift(s.first[st.act] || s.first.call);
        return { type: 'mono', lines: lines, first: !!s.first, ending: !!s.ending };
      case 'ending':
        this.ended = s.id;
        return { type: 'ending', id: s.id, info: story.endings[s.id] };
      case 'goto': this.stack = []; this.enter(s.s); return this.queue.shift();
      case 'choice': case 'explore': case 'puzzle': case 'final':
        fr.i--; // 응답을 받을 때까지 같은 자리에 머문다
        this.wait = { step: s, frame: fr };
        return this.view();
    }
    throw new Error('알 수 없는 단계: ' + s.t);
  };

  Game.prototype.view = function () {
    var s = this.wait.step, st = this.st, self = this;
    if (s.t === 'choice') {
      return { type: 'choice', opts: s.opts.filter(function (o) { return evalCond(o.c, st); }).map(function (o) { return { label: o.label }; }) };
    }
    if (s.t === 'final') {
      return {
        type: 'final', opts: s.opts.map(function (o) {
          var open = evalCond(o.c, st);
          return { label: open || !o.hide ? o.label : '？？？', open: open, lock: open ? null : (o.lock || null), hidden: !!o.hide };
        })
      };
    }
    if (s.t === 'explore') {
      var pts = s.points.filter(function (p) { return evalCond(p.c, st); }).map(function (p) {
        return { id: p.id, label: p.label, seen: !!st.seen[p.id], req: !!p.req };
      });
      return { type: 'explore', id: s.id, points: pts, canLeave: this.canLeave(s), exit: s.exit };
    }
    if (s.t === 'puzzle') return { type: 'puzzle', p: s, hints: st.hints[s.id] || 0, pressed: this.wait.pressed || [] };
  };

  Game.prototype.canLeave = function (s) {
    var st = this.st;
    var allNeed = s.need.every(function (id) { return st.seen[id]; });
    var cnt = s.points.filter(function (p) { return st.seen[p.id]; }).length;
    return allNeed && cnt >= (s.min || 0);
  };

  Game.prototype.release = function (push, advance) {
    var w = this.wait; this.wait = null;
    if (advance) w.frame.i++; // 응답이 끝난 단계는 지나간다
    if (push) this.push(push);
    return w;
  };

  Game.prototype.choose = function (i) {
    var w = this.wait, s = w && w.step;
    if (!s) throw new Error('고를 것이 없음');
    var st = this.st;
    if (s.t === 'choice') {
      var o = s.opts.filter(function (o) { return evalCond(o.c, st); })[i];
      this.release(o.steps, true);
      return true;
    }
    if (s.t === 'final') {
      var f = s.opts[i];
      if (!evalCond(f.c, st)) return false; // 잠긴 선택지는 고를 수 없다
      st.act = f.act; st.flags.final = f.end;
      var end = st.flags.rescued ? f.end : 'E4';
      var seq = [];
      if (f.act === 'call' || f.end === 'H') seq.push({ t: 'goto_inline', s: 'pre_call' });
      if (f.act === 'write' || f.end === 'H') seq.push({ t: 'goto_inline', s: 'pre_write' });
      seq.push({ t: 'goto_inline', s: end });
      this.release(null, true);
      var self = this;
      // 직전 장면과 엔딩 장면의 단계를 이어 붙인다
      var steps = [];
      seq.forEach(function (q) { steps = steps.concat(self.story.scenes[self.index[q.s]].steps); });
      this.push(steps);
      return true;
    }
    throw new Error('choose 불가: ' + s.t);
  };

  Game.prototype.examine = function (pid) {
    var s = this.wait && this.wait.step;
    if (!s || s.t !== 'explore') throw new Error('조사 중이 아님');
    var p = s.points.filter(function (x) { return x.id === pid; })[0];
    if (!p || !evalCond(p.c, this.st)) throw new Error('없는 조사 지점: ' + pid);
    this.st.seen[pid] = true;
    var steps = [{ t: 'examine', id: pid, label: p.label }];
    var back = this.st.img;
    if (p.img) steps.push({ t: 'img', id: p.img });
    steps = steps.concat(p.steps);
    if (p.img) steps.push({ t: 'img', id: back ? back.id : null, overlay: back ? back.overlay : null });
    steps.push({ t: 'examined', id: pid });
    this.release(steps);
  };

  Game.prototype.leave = function () {
    var s = this.wait && this.wait.step;
    if (!s || s.t !== 'explore' || !this.canLeave(s)) return false;
    this.release(null, true);
    return true;
  };

  Game.prototype.hint = function () {
    var s = this.wait && this.wait.step;
    if (!s || s.t !== 'puzzle' || !s.hints) return null;
    var n = Math.min((this.st.hints[s.id] || 0) + 1, s.hints.length);
    this.st.hints[s.id] = n;
    return s.hints.slice(0, n);
  };

  /* 퍼즐 응답. 결과 {ok, done} — 틀리면 반응 대사가 흐른 뒤 같은 퍼즐로 돌아온다. */
  Game.prototype.answer = function (v) {
    var w = this.wait, p = w && w.step;
    if (!p || p.t !== 'puzzle') throw new Error('퍼즐 중이 아님');
    var ok = false, key = null;
    switch (p.kind) {
      case 'code': ok = v === p.answer; key = v; break;
      case 'pick': ok = v === p.answer; key = String(v); break;
      case 'multi': var a = v.slice().sort().join(','); ok = a === p.answer.slice().sort().join(','); key = a; break;
      case 'order': ok = v.join('') === p.answer.join(''); break;
      case 'assemble': ok = v === 'ok'; break;
      case 'useItem': ok = v === p.answer; break;
      case 'buttons':
        w.pressed = w.pressed || [];
        if (w.pressed.indexOf(v) < 0) w.pressed.push(v);
        var done = w.pressed.length === p.buttons.length;
        var steps = p.buttons[v].steps.slice();
        if (done) { this.release(steps, true); }
        else { this.wait = null; this.push(steps); this._resumeWait(w); }
        return { ok: true, done: done };
    }
    if (ok) {
      this.release(p.ok, true);
      return { ok: true, done: true };
    }
    var react = (key !== null && p.special && p.special[key]) || p.wrong || [];
    if (p.oneShot) {
      this.release((p.special && p.special[key] || []).concat(p.wrong || []), true);
      return { ok: false, done: true };
    }
    this.release(react.length ? react : [{ t: 'sys', x: '맞지 않는다.' }]);
    return { ok: false, done: false };
  };

  // 리모컨처럼 여러 번 누르는 퍼즐: 반응 대사가 끝나면 누른 기록을 지닌 채 다시 기다린다
  Game.prototype._resumeWait = function (w) {
    var self = this, fr = w.frame;
    // 반응 단계 맨 끝에 '기다림 복귀' 표식을 둔다
    var top = this.stack[this.stack.length - 1];
    top.steps = top.steps.concat([{ t: 'rewait', w: w }]);
  };

  var baseExec = Game.prototype.exec;
  Game.prototype.exec = function (s, fr) {
    if (s.t === 'examine') return { type: 'examine', id: s.id, label: s.label };
    if (s.t === 'examined') return { type: 'examined', id: s.id };
    if (s.t === 'sys') return { type: 'line', line: s };
    if (s.t === 'rewait') {
      // 원래 퍼즐 단계로 돌아가 누른 기록을 이어 간다
      this.stack.pop();
      this.wait = s.w;
      return this.view();
    }
    return baseExec.call(this, s, fr);
  };

  /* 가방에서 카세트를 뒤집어 본다 (선택 조사) */
  Game.prototype.canFlip = function () { return !!this.st.items.cassette && !this.st.k.K14; };
  Game.prototype.flip = function () {
    if (!this.canFlip()) return [];
    var steps = this.story.items.cassette.flip.steps, out = [];
    for (var i = 0; i < steps.length; i++) { var e = baseExec.call(this, steps[i], null); if (e) out.push(e); }
    return out;
  };

  Game.evalCond = evalCond;
  if (typeof module !== 'undefined') module.exports = Game; else root.Game = Game;
})(this);
