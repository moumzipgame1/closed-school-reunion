// 자동 검증: node tools/validate.js
// 1) 데이터 정적 점검  2) 봇이 실제 엔진으로 끝까지 플레이해 엔딩 5개 도달·잠금 조건 확인
'use strict';
const path = require('path');
const fs = require('fs');
const STORY = require(path.join(__dirname, '../js/story.js'));
const Game = require(path.join(__dirname, '../js/core.js'));

let fails = 0, passes = 0;
const ok = (cond, msg) => { if (cond) { passes++; } else { fails++; console.log('  ✗ ' + msg); } };
const section = t => console.log('\n■ ' + t);

// ───── 1. 정적 점검 ─────
section('정적 점검');
const ids = new Set(STORY.scenes.map(s => s.id));
const usedImg = new Set(), clueGiven = new Set(), itemGiven = new Set(), conds = [];
function walk(steps, where) {
  (steps || []).forEach(s => {
    if (s.t === 'img' && s.id) usedImg.add(s.id);
    if (s.t === 'img' && s.overlay) ok(STORY.overlays[s.overlay], `${where}: 없는 글자 얹기 ${s.overlay}`);
    if (s.t === 'clue') { clueGiven.add(s.k); ok(STORY.clues[s.k], `${where}: 없는 단서 ${s.k}`); }
    if (s.t === 'item') { itemGiven.add(s.id); ok(STORY.items[s.id], `${where}: 없는 아이템 ${s.id}`); }
    if (s.t === 'goto') ok(ids.has(s.s), `${where}: 없는 장면으로 이동 ${s.s}`);
    if (s.c) conds.push([s.c, where]);
    if (s.t === 'puzzle') {
      if (!s.nohint) ok(s.hints && s.hints.length === 3 && s.hints.every(Boolean), `${where}: ${s.id} 힌트 3단계 아님`);
      walk(s.wrong, where); walk(s.ok, where);
      Object.values(s.special || {}).forEach(v => walk(v, where));
      (s.buttons || []).forEach(b => walk(b.steps, where));
    }
    if (s.t === 'if') { conds.push([s.c, where]); walk(s.then, where); walk(s.else, where); }
    (s.opts || []).forEach(o => { if (o.c) conds.push([o.c, where]); walk(o.steps, where); if (o.end) ok(ids.has(o.end), `${where}: 없는 엔딩 ${o.end}`); });
    (s.points || []).forEach(p => { if (p.c) conds.push([p.c, where]); if (p.img) usedImg.add(p.img); walk(p.steps, where); });
    if (s.t === 'explore') s.need.forEach(n => ok(s.points.some(p => p.id === n), `${where}: 필수 지점 ${n} 없음`));
  });
}
STORY.scenes.forEach(s => walk(s.steps, s.id));
walk(STORY.items.cassette.flip.steps, '가방:카세트');
Object.values(STORY.items).forEach(it => usedImg.add(it.icon));
const fakeSt = { k: {}, items: {}, flags: {}, seen: {} };
conds.forEach(([c, w]) => { try { Game.evalCond(c, fakeSt); passes++; } catch (e) { ok(false, `${w}: ${e.message}`); } });
for (let i = 1; i <= 17; i++) ok(clueGiven.has('K' + i), `단서 K${i}를 얻는 곳이 없음`);
Object.keys(STORY.items).forEach(k => ok(itemGiven.has(k), `아이템 ${k}를 얻는 곳이 없음`));
const imgKeys = Object.keys(STORY.images);
ok(imgKeys.length === 34, `그림 목록이 34개가 아님 (${imgKeys.length})`);
imgKeys.forEach(k => ok(usedImg.has(k), `그림 ${k} (${STORY.images[k].file})를 쓰는 곳이 없음`));
[...usedImg].forEach(k => ok(STORY.images[k], `목록에 없는 그림 ${k}`));
const icons = new Set(Object.values(STORY.items).map(i => i.icon));
ok(icons.size === 6, `아이템 아이콘이 6종이 아님 (${icons.size})`);
['E1', 'E2', 'E3', 'E4', 'H'].forEach(e => ok(ids.has(e) && STORY.endings[e], `엔딩 ${e} 장면/도감 정보 없음`));
// 실제 그림 파일이 있으면 이름을 대조 (없으면 자리표시로 돈다)
const imgDir = path.join(__dirname, '../assets/img');
const present = fs.existsSync(imgDir) ? fs.readdirSync(imgDir).filter(f => /\.(png|jpe?g|webp)$/i.test(f)) : [];
const expected = new Set(imgKeys.map(k => STORY.images[k].file));
present.filter(f => !/^ui_/.test(f)).forEach(f => ok(expected.has(f), `assets/img/${f}는 그림 목록에 없는 파일명`));
console.log(`  그림 파일: ${present.filter(f => expected.has(f)).length}/34개 있음 (없는 것은 자리표시로 표시)`);
const webDir = path.join(imgDir, 'web');
if (fs.existsSync(webDir)) {
  const web = new Set(fs.readdirSync(webDir));
  present.filter(f => expected.has(f)).forEach(f => ok(web.has(f.replace(/\.png$/, '.webp')), `${f}의 화면용 WebP가 없음 — tools/optimize_images.py 실행`));
  // 화면 꾸밈용 칠판 그림 (메인 화면 · 선택창)
  ['ui_title_board.webp', 'ui_choice_board.webp', 'ui_choice_surface.webp'].forEach(f => ok(web.has(f), `칠판 그림 ${f}가 없음`));
}

// ───── 2. 플레이 시뮬레이션 ─────
function play(opt) {
  opt = Object.assign({ skip: [], flip: true, host: 2, final: 0, choicePick: 0, wrongFirst: true, saveAt: null }, opt);
  let g = new Game(STORY); g.newGame();
  const log = { clues: [], final: null, ending: null, scenes: [] };
  for (let n = 0; n < 20000; n++) {
    const e = g.next();
    if (e.type === 'scene') {
      log.scenes.push(e.id);
      if (opt.saveAt === e.id) { const cp = JSON.parse(JSON.stringify(g.save())); g = new Game(STORY); g.load(cp); g.next(); }
    }
    if (e.type === 'clue') log.clues.push(e.k);
    if (e.type === 'item' && e.id === 'cassette' && opt.flip) g.flip().forEach(x => x.type === 'clue' && log.clues.push(x.k));
    if (e.type === 'choice') g.choose(Math.min(opt.choicePick, e.opts.length - 1));
    else if (e.type === 'explore') {
      const seenN = e.points.filter(p => p.seen).length;
      const p = e.points.find(p => !p.seen && !opt.skip.includes(p.id) && (opt.all !== false || p.req || seenN === 0));
      if (p) g.examine(p.id); else if (!g.leave()) throw new Error('조사 화면에서 나갈 수 없음: ' + e.id);
    } else if (e.type === 'puzzle') {
      const p = e.p;
      if (opt.wrongFirst && !p.oneShot && p.kind !== 'buttons' && !e._tried) {
        g._tried = g._tried || {};
        if (!g._tried[p.id]) { g._tried[p.id] = 1; ok(!wrongAns(g, p).ok, `${p.id}: 오답이 정답 처리됨`); continue; }
      }
      if (p.hints) ok(g.hint().length >= 1, `${p.id}: 힌트가 나오지 않음`);
      const r = g.answer(rightAns(p, opt, g));
      if (p.kind === 'buttons') continue;
      if (p.id !== 'p_host') ok(r.ok, `${p.id}: 정답이 통과되지 않음`);
    } else if (e.type === 'final') {
      log.final = e.opts;
      if (!e.opts[opt.final].open) { ok(g.choose(opt.final) === false, '잠긴 선택지가 골라짐'); log.ending = 'LOCKED'; return log; }
      g.choose(opt.final);
    } else if (e.type === 'ending') log.ending = e.id;
    else if (e.type === 'end') return log;
  }
  throw new Error('끝나지 않음');
}
function rightAns(p, opt, g) {
  switch (p.kind) {
    case 'code': return p.answer;
    case 'pick': return p.id === 'p_host' ? opt.host : p.answer;
    case 'multi': return p.answer;
    case 'order': return p.answer;
    case 'assemble': return 'ok';
    case 'useItem': return p.answer;
    case 'buttons': { const w = g.wait; const done = (w.pressed || []); return [0, 1, 2].find(i => !done.includes(i)); }
  }
}
function wrongAns(g, p) {
  switch (p.kind) {
    case 'code': return g.answer(Object.keys(p.special || {})[0] || '0000');
    case 'pick': return g.answer((p.answer + 1) % p.options.length);
    case 'multi': return g.answer([3]);
    case 'order': return g.answer(p.shuffle);
    case 'assemble': return g.answer('bad');
    case 'useItem': return g.answer('envelope');
  }
}

const cases = [
  ['모든 단서 + 숨김 선택', { final: 3 }, 'H'],
  ['모든 단서 + 이름을 부른다', { final: 0 }, 'E1'],
  ['모든 단서 + 이름을 지운다', { final: 1 }, 'E2'],
  ['모든 단서 + 담임 이름', { final: 2 }, 'E3'],
  ['다른 선택지 경로(2번째 선택지) + 숨김', { final: 3, choicePick: 1 }, 'H'],
  ['K6(열쇠 꾸러미) 놓침 → 이름을 부른다', { skip: ['keys'], final: 0 }, 'E4'],
  ['K6 놓침 → 지운다', { skip: ['keys'], final: 1 }, 'E4'],
  ['K6 놓침 → 담임 이름', { skip: ['keys'], final: 2 }, 'E4'],
  ['K3(출석부 15번) 놓침 → 이름을 부른다 잠김', { skip: ['att15'], final: 0 }, 'LOCKED'],
  ['K3 놓침 → 숨김도 아니고 E3는 열림', { skip: ['att15'], final: 2 }, 'E3'],
  ['카세트 안 뒤집음(K14) → 숨김 잠김', { flip: false, final: 3 }, 'LOCKED'],
  ['주최자 오답(K17 없음) → 숨김 잠김', { host: 0, final: 3 }, 'LOCKED'],
  ['주최자 오답 → E3는 열림', { host: 0, final: 2 }, 'E3'],
  ['필수만 조사 → 은비 구출 실패 → E4', { all: false, final: 1 }, 'E4'],
  ['5장에서 저장 후 이어하기 → 숨김', { saveAt: '5-3', final: 3 }, 'H'],
  ['7장에서 저장 후 이어하기 → E1', { saveAt: '7-2', final: 0 }, 'E1'],
];
section('플레이 시뮬레이션');
const reached = new Set();
cases.forEach(([name, opt, want]) => {
  let r;
  try { r = play(opt); } catch (e) { ok(false, `${name}: 오류 ${e.message}`); return; }
  reached.add(r.ending);
  const good = r.ending === want;
  ok(good, `${name}: 기대 ${want}, 실제 ${r.ending}`);
  console.log(`  ${good ? '✓' : '✗'} ${name} → ${r.ending} (단서 ${new Set(r.clues).size}개)`);
});
['E1', 'E2', 'E3', 'E4', 'H'].forEach(e => ok(reached.has(e), `엔딩 ${e}에 도달하는 경로 없음`));
// 숨김 선택지는 잠겨 있을 때 '？？？'로 보여야 한다
const lockedRun = play({ flip: false, final: 3 });
ok(lockedRun.final && lockedRun.final[3].label === '？？？', '잠긴 숨김 선택지가 ？？？로 가려지지 않음');
ok(lockedRun.final && lockedRun.final[0].open && !lockedRun.final[3].open, '잠금 표시가 조건과 다름');
const k3run = play({ skip: ['att15'], final: 1 });
ok(k3run.final[0].lock && k3run.final[0].label === '이름을 부른다', '잠긴 일반 선택지는 문구와 이유가 보여야 함');

console.log(`\n결과: 통과 ${passes} / 실패 ${fails}`);
process.exit(fails ? 1 : 0);
