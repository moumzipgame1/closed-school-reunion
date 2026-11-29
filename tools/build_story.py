# -*- coding: utf-8 -*-
"""대사 문서(markdown 내보내기)에서 문장을 줄 번호로 그대로 가져와 js/story.js를 만든다.
사용법: python3 tools/build_story.py <대사.md> <출력 js/story.js>
문장은 고치지 않는다. 이 파일은 '어느 줄이 어느 장면에 들어가는지'와 상호작용 구조만 정한다."""
import json, re, sys

SRC, OUT = sys.argv[1], sys.argv[2]
RAW = open(SRC, encoding='utf-8').read().split('\n')
USED = set()


def unesc(s):
    return re.sub(r'\\(.)', r'\1', s)


def ln(n):
    USED.add(n)
    return unesc(RAW[n - 1])


def after(s, sep=': '):
    return s.split(sep, 1)[1]


ITEM_BY_NAME = [
    ('담임 수첩의 찢긴 장 (위', 'note_top'), ('담임 수첩의 찢긴 장 (아래', 'note_bottom'),
    ('출석부', 'attendance'), ('초대장 봉투', 'envelope'), ('방송실 카세트', 'cassette'),
    ('B의 리모컨', 'remote'), ('창고 열쇠', 'key'),
]
TOKEN = re.compile(r'(【단서】|【가방】|【상태】|\*\*[^*]{1,12}\*\*: |\*[^*]+\*)')


def para(text):
    """한 문단을 지문/대사/속마음/단서/가방 단계로 나눈다."""
    out, cur, mode = [], '', None  # mode: ('n',) or ('s', who)
    def flush():
        nonlocal cur
        t = cur.strip()
        if t:
            if mode and mode[0] == 's':
                out.append({'t': 's', 'who': mode[1], 'x': t})
            else:
                out.append({'t': 'n', 'x': t})
        cur = ''
    parts = TOKEN.split(text)
    i = 0
    while i < len(parts):
        p = parts[i]
        if p in ('【단서】', '【가방】', '【상태】'):
            flush(); mode = None
            # 표지 내용은 다음 표지/속마음/대사 전까지
            body = ''
            j = i + 1
            while j < len(parts) and not (parts[j] in ('【단서】', '【가방】', '【상태】') or parts[j].startswith('*')):
                body += parts[j]; j += 1
            body = body.strip()
            if p == '【단서】':
                m = re.match(r'(K\d+)\s*(.*)', body)
                out.append({'t': 'clue', 'k': m.group(1), 'd': m.group(2).strip()})
            elif p == '【가방】':
                for name, iid in ITEM_BY_NAME:
                    if body.startswith(name):
                        out.append({'t': 'item', 'id': iid}); break
                else:
                    raise SystemExit('알 수 없는 아이템: ' + body)
            i = j; continue
        if p.startswith('**') and p.endswith('**: '):
            flush(); mode = ('s', p[2:-4])
        elif p.startswith('*') and p.endswith('*') and len(p) > 2:
            flush(); out.append({'t': 'i', 'x': p[1:-1].strip()}); mode = None
        else:
            cur += p
        i += 1
    flush()
    return out


def point_parts(text):
    """'▶ **라벨** 본문' → (라벨, 본문 단계들)"""
    m = re.match(r'▶ ((?:\*\*[^*]+\*\* ?)+)(.*)', text)
    label = re.sub(r'\*\*', '', m.group(1)).replace('  ', ' ').strip()
    body = re.sub(r'^\([^)]*\)\s*', '', m.group(2).strip())
    return label, para(body)


def L(a, b=None):
    """a~b줄을 단계로. 인용(>)은 문서 카드로 묶는다."""
    b = b or a
    steps, quote = [], None
    for n in range(a, b + 1):
        s = ln(n)
        if s.startswith('>'):
            body = s[1:].strip()
            if quote is None:
                quote = [[]]; steps.append({'t': 'doc', 'lines': quote})
            if body == '':
                quote.append([])
            else:
                quote[-1].append(body)
            continue
        if s.strip() == '':
            continue
        quote = None
        if s.startswith('▶ '):
            label, body = point_parts(s)
            if body and body[0]['t'] == 'n':
                body[0] = {'t': 'x', 'label': label, 'x': body[0]['x']}
            else:
                body.insert(0, {'t': 'x', 'label': label, 'x': ''})
            steps += body
        else:
            steps += para(s)
    for st in steps:
        if st['t'] == 'doc':
            st['lines'] = ['\n'.join(p) for p in st['lines'] if p]
    return steps


def Q(a, b):
    """인용 줄만 문자열 목록으로 (퍼즐 조각 등)."""
    d = L(a, b)
    assert len(d) == 1 and d[0]['t'] == 'doc', (a, b)
    return d[0]['lines']


def H(a, b):
    for n in range(a, b + 1):
        assert RAW[n - 1].startswith('- 힌트 '), ('힌트 줄 아님', n)
    return [re.sub(r'^- 힌트 \d: ', '', ln(n)) for n in range(a, b + 1)]


def opts(n):
    s = ln(n)
    return [o.strip().replace(' (정답)', '') for o in s.split('◇') if o.strip()]


def P(line):
    """▶ 한 줄 → 조사 지점"""
    label, body = point_parts(ln(line))
    return label, body


def pt(pid, line=None, extra=None, req=False, c=None, img=None, label=None, body=None):
    if line is not None:
        lab, b = P(line)
    else:
        lab, b = label, []
    if body is not None:
        b = body
    d = {'id': pid, 'label': label or lab, 'steps': b + (extra or [])}
    if req: d['req'] = True
    if c: d['c'] = c
    if img: d['img'] = img
    return d


def explore(eid, points, need=(), mn=0, exit_label='다음으로'):
    return {'t': 'explore', 'id': eid, 'points': points, 'need': list(need), 'min': mn, 'exit': exit_label}


def choice(*options):
    return {'t': 'choice', 'opts': [dict(label=o[0], steps=o[1], **(o[2] if len(o) > 2 else {})) for o in options]}


def IF(c, then, els=None):
    return {'t': 'if', 'c': c, 'then': then, 'else': els or []}


def img(i, overlay=None):
    d = {'t': 'img', 'id': i}
    if overlay: d['overlay'] = overlay
    return d


def mono(a, b, ending=False):
    d = {'t': 'mono', 'lines': L(a, b)[0]['lines']}
    if ending: d['ending'] = True
    return d


def strip_hdr(n):
    return re.sub(r'^\*\*\[[^\]]+\]\*\*\s*', '', ln(n))


SC = []
def scene(sid, steps, ch, **kw):
    d = {'id': sid, 'ch': ch, 'steps': steps}; d.update(kw); SC.append(d)

N = lambda x: {'t': 'n', 'x': x}
I_ = lambda x: {'t': 'i', 'x': x}
SET = lambda f, v=True: {'t': 'set', 'f': f, 'v': v}
TONE = lambda v: {'t': 'tone', 'v': v}
CH = lambda n, title: {'t': 'chapter', 'n': n, 'title': title}

ln(65); ln(67); ln(69)  # 시작 화면은 화면 UI가 담당

# ───────── 1장 교실 ─────────
scene('1-1', [CH(1, '교실'), img('s01'), *L(73, 85)], 1)
scene('1-2', [img('s02'), *L(89, 111)], 1)
scene('1-3', [img('s03'), *L(115, 143)], 1)
scene('1-4', [img('s03'), explore('ex1_4', [
    pt('photo', 147, img='s05'),
    pt('window', 149),
    pt('motto', 151),
    pt('duty', 153, extra=L(155, 161), req=True),
    pt('desk', 163, req=True),
    pt('envelope', 165, req=True),
    pt('chairs', 167),
], need=['duty', 'desk', 'envelope'])], 1)
scene('1-5', [img('s03'), *L(171, 215)], 1)
scene('1-6', [*L(219, 225),
              choice((opts(227)[0], [])),
              *L(229, 233), img('s04', 'chalk1'), *L(235, 249),
              explore('ex1_6', [pt('chalk', 251)])], 1)
ln(259); ln(260)
scene('1-7', [img('s03'), *L(255, 257),
    {'t': 'puzzle', 'id': 'p_drawer', 'kind': 'code', 'title': '교탁 서랍 자물쇠', 'len': 4, 'keys': '0123456789',
     'answer': '1467', 'wrong': [N(after(ln(261)))], 'special': {'1567': [I_(after(ln(262)).strip('*'))]},
     'hints': H(263, 265)},
    *L(267, 279)], 1)
scene('1-8', [explore('ex1_8', [pt('att15', 283, extra=L(285)), pt('order', 287)])], 1)
scene('1-9', [mono(291, 303)], 1)

# ───────── 2장 ─────────
NAMES = ['강태성', '김다은', '김준호', '박서연', '오은비', '윤서진', '이수아', '임채원', '장우진', '정민혁',
         '조하늘', '최민서', '한도윤', '황지섭', '송하람']
scene('2-1', [CH(2, '교무실·복도'), img('s03'), *L(309, 327)], 2)
ln(335); ln(337); ln(351); ln(371)
w = opts(333)
scene('2-2', [img(None), *L(331), explore('ex2_2', [
    pt('w_sua', label=w[0], body=L(339, 349)),
    pt('w_min', label=w[1], body=L(353, 369)),
    pt('w_doy', label=w[2], body=L(373, 387)),
], mn=1, exit_label='교무실 문 앞으로')], 2)
scene('2-3', [img('s06'), *L(391), explore('ex2_3', [
    pt('desk2', 393), pt('cab1', 395),
    pt('keylog', 397, extra=L(399, 417), req=True),
    pt('cab2', 419, req=True),
], need=['keylog', 'cab2'])], 2)
ln(433); ln(435)
scene('2-4', [img('s07'), *L(423, 431),
    {'t': 'puzzle', 'id': 'p_album', 'kind': 'pick', 'style': 'names', 'title': '졸업앨범의 빈자리',
     'prompt': re.sub(r'^\*\*질문\*\*: ', '', ln(433)), 'options': [f'{i+1} {n}' for i, n in enumerate(NAMES)],
     'answer': 14, 'special': {'13': para(after(ln(436)))}, 'wrong': [I_(after(ln(437)).strip('*'))],
     'hints': H(438, 440)},
    *L(442, 464)], 2)
ln(480); ln(482); ln(486)
sd = opts(478)
scene('2-5', [img('s06'), *L(468, 476),
    choice((sd[0], [SET('side', True), *L(484)]), (sd[1], [SET('side', False), *L(488)])),
    {'t': 'fx', 'v': 'flicker'}, *L(490, 498)], 2)
scene('2-6', [mono(502, 512)], 2)

# ───────── 3장 ─────────
scene('3-1', [CH(3, '체육관·창고'), img('s06'), *L(518, 546)], 3)
scene('3-2', [img('s08'), *L(550, 554), explore('ex3_2', [
    pt('door', 556, req=True), pt('speaker', 558), pt('clock', 560)], need=['door'])], 3)
ln(578)
scene('3-3', [img('s09'), *L(564, 566), explore('ex3_3', [
    pt('flash', 568), pt('inhaler', 570, req=True), pt('keys', 572)], need=['inhaler']),
    *L(574, 576),
    IF('f:side', [I_(after(ln(580)).strip('*'))], [I_(after(ln(581)).strip('*'))])], 3)
q1 = opts(593)
ln(591); ln(598); ln(608)
scene('3-4', [*L(585, 589),
    {'t': 'puzzle', 'id': 'p_q1', 'kind': 'pick', 'title': '사라진 십오 분 — 첫째 질문', 'nohint': True,
     'prompt': re.sub(r'^\*\*첫째 질문\*\*: ', '', ln(591)), 'options': q1, 'answer': 2,
     'special': {'0': [I_(after(ln(595)).strip('*'))], '1': [I_(after(ln(596)).strip('*'))]}, 'wrong': []},
    {'t': 'puzzle', 'id': 'p_q2', 'kind': 'multi', 'title': '사라진 십오 분 — 둘째 질문',
     'prompt': re.sub(r'^\*\*둘째 질문\*\*: ', '', ln(598)),
     'table': [[c.strip() for c in ln(n).strip('|').split('|')] for n in (600, 602, 603, 604, 605, 606)],
     'options': ['서진', '수아', '민혁', '도윤', '태성'], 'answer': [4],
     'special': {'3': [I_(after(ln(609)).strip('*'))]}, 'wrong': [], 'hints': H(610, 612)},
    *L(614, 622)], 3)
ln(601)
scene('3-5', [*L(626, 680)], 3)
scene('3-6', [mono(684, 696)], 3)

# ───────── 4장 회상 1 ─────────
ln(700)
scene('4-1', [CH(4, '회상 1 — 그날 오후'), TONE('sepia'), img('s10'), *L(704, 712),
              explore('ex4_1', [pt('child', 714), pt('tbook', 716)])], 4)
scene('4-2', [img('s11'), *L(720, 728), explore('ex4_2', [pt('knock', 730), pt('gclock', 732)])], 4)
scene('4-3', [img('s12'), *L(736, 740), explore('ex4_3', [pt('mop', 742), pt('runner', 744)])], 4)
scene('4-4', [img('s13'), *L(748, 758), explore('ex4_4', [pt('aclock', 760), pt('bag', 762), pt('teacher', 764)])], 4)
ln(770); ln(785)
scene('4-5', [*L(768),
    {'t': 'puzzle', 'id': 'p_memory', 'kind': 'pick', 'style': 'cards', 'title': '기억의 어긋남',
     'prompt': re.sub(r'^\*\*질문\*\*: ', '', ln(770)), 'options': opts(772), 'answer': 1,
     'wrong': [I_(after(ln(774)).strip('*'))], 'special': {}, 'hints': H(775, 777)},
    *L(779, 783), IF('K9', [I_(re.sub(r'^- ', '', ln(787)).strip('*'))])], 4)
scene('4-6', [TONE(None), img('s09'), *L(791, 813)], 4)
scene('4-7', [mono(817, 827)], 4)

# ───────── 5장 ─────────
ln(861); ln(867)
scene('5-1', [CH(5, '특별실 — 음악실·방송실'), img('s14'), *L(833, 853),
    explore('ex5_1', [pt('tenv', 855, req=True)], need=['tenv']),
    *L(857),
    choice((opts(859)[0], L(863, 865)), (opts(859)[1], L(869))),
    *L(871)], 5)
scene('5-2', [img('s15'), *L(875), explore('ex5_2', [pt('step', 877), pt('sclock', 879)]), *L(881)], 5)
p887 = ln(887)
pa, pb = p887.split(' ▶ **피아노 윗뚜껑** ')
pb = re.sub(r'^\([^)]*\)\s*', '', pb)
p895 = ln(895)
da, db = p895.split(' (K9가 있으면 추가) ')
scene('5-3', [img('s16'), *L(885), explore('ex5_3', [
    pt('piano', label='피아노', body=point_parts(pa)[1]),
    pt('lid', label='피아노 윗뚜껑', body=para(pb) + L(889, 891), c='seen:piano', req=True),
    pt('score', 893, req=True),
    pt('duty5', label='음악실 청소 당번표', body=point_parts(da)[1] + [IF('K9', para(db))]),
    pt('doorway', 897),
], need=['lid', 'score'])], 5)
po = opts(903)
pocket = L(909, 915) + L(917)
ln(905); ln(907); ln(919); ln(924)
speaker_txt = re.sub(r'\s*\(→[^)]*\)$', '', strip_hdr(905))
j_none = after(ln(956)); j_k6 = after(ln(957))
ja, jb = j_k6.split(' ◇ 점퍼 주머니를 뒤진다 ')
scene('5-4', [*L(901),
    choice((po[0], pocket), (po[1], [*para(speaker_txt), choice((po[0], pocket))])),
    {'t': 'puzzle', 'id': 'p_remote', 'kind': 'buttons', 'title': '리모컨', 'nohint': True,
     'buttons': [{'label': re.sub(r'^- (버튼 \d): .*', r'\1', ln(n)), 'steps': [N(after(ln(n)))]} for n in (921, 922, 923)]},
    *L(926, 952),
    explore('ex5_4', [pt('jacket', label='바닥의 점퍼', req=True, body=[
        IF('K6', [*para(ja), choice(('점퍼 주머니를 뒤진다', para(jb)))], para(j_none))])],
        need=['jacket'], exit_label='방송실로')], 5)
ln(954); ln(955)
ln(969); ln(970)
scene('5-5', [img('s15'), *L(961, 967),
    {'t': 'puzzle', 'id': 'p_bcast', 'kind': 'code', 'title': '방송실 문 번호 자물쇠', 'len': 4, 'keys': '12345',
     'answer': '5531', 'wrong': [N(after(ln(970)))], 'special': {'5235': [I_(after(ln(971)).strip('*'))]},
     'hints': H(972, 974)}], 5)
k14 = point_parts(ln(986))
scene('5-6', [img('s17'), *L(978), explore('ex5_6', [
    pt('amp', 980), pt('deck', 982), pt('shelf', 984, req=True),
    pt('drawer', 988, extra=L(990, 998), req=True),
], need=['shelf', 'drawer'], exit_label='찢긴 장을 맞춘다')], 5)
ln(1002); ln(1009); ln(1019)
scene('5-7', [
    {'t': 'puzzle', 'id': 'p_pieces', 'kind': 'assemble', 'title': '찢긴 장 맞추기 — 1단계',
     'prompt': re.sub(r'^\*\*1단계\*\*: ', '', ln(1002)), 'top': Q(269, 269)[0], 'bottom': Q(990, 994),
     'wrong': [], 'hints': H(1005, 1007)},
    N(after(ln(1004))), {'t': 'drop', 'id': 'note_top'}, {'t': 'drop', 'id': 'note_bottom'},
    {'t': 'item', 'id': 'note_full'}, *L(1011, 1017),
    {'t': 'puzzle', 'id': 'p_hand', 'kind': 'pick', 'style': 'cards', 'title': '찢긴 장 맞추기 — 2단계',
     'prompt': re.sub(r'^\*\*2단계\*\*: ', '', ln(1019)), 'options': opts(1021), 'answer': 3,
     'wrong': [I_(after(ln(1024)).strip('*'))], 'special': {}, 'hints': H(1025, 1027)},
    N(after(ln(1023))), *L(1029, 1033)], 5)
ln(1043); ln(1055); ln(1063)
so = opts(1041)
scene('5-8', [*L(1037, 1039), choice((so[0], L(1045, 1053)), (so[1], L(1057, 1061))),
              *L(1065, 1071), {'t': 'drop', 'id': 'cassette'}], 5)
scene('5-9', [mono(1075, 1087)], 5)

# ───────── 6장 회상 2 ─────────
ln(1091)
frag = [('ㄱ', Q(1105, 1105)[0]), ('ㄴ', Q(1109, 1109)[0]), ('ㄷ', Q(1113, 1113)[0]), ('ㄹ', Q(1117, 1117)[0])]
for n in (1103, 1107, 1111, 1115, 1119): ln(n)
scene('6-1', [CH(6, '회상 2 — 그날 진짜 장면'), TONE('tape'), img(None), *L(1095, 1097)], 6)
scene('6-2', [N(ln(1101).split(' (게임')[0]),
    {'t': 'puzzle', 'id': 'p_tape', 'kind': 'order', 'title': '끊긴 녹음 잇기',
     'frags': [{'key': k, 'text': t} for k, t in frag], 'shuffle': ['ㄷ', 'ㄱ', 'ㄹ', 'ㄴ'],
     'answer': ['ㄱ', 'ㄴ', 'ㄷ', 'ㄹ'], 'wrong': [N(after(ln(1120)).split(' *')[0]), I_(after(ln(1120)).split(' *', 1)[1].strip('*'))],
     'hints': H(1121, 1123)},
    *[{'t': 'doc', 'lines': [t], 'style': 'tape'} for _, t in frag],
    *L(1125, 1127)], 6)
scene('6-3', [TONE('gray'), img('s18'), *L(1131, 1139), img('s20'), *L(1141, 1149)], 6)
scene('6-4', [img('s19'), *L(1153, 1177)], 6)
scene('6-5', [img('s21'), *L(1181, 1191)], 6)
scene('6-6', [*L(1195, 1219)], 6)
scene('6-7', [IF('K14', [TONE(None), img('s17'), *L(1223, 1225),
    choice((opts(1227)[0], [])), *L(1229, 1245)])], 6)
scene('6-8', [mono(1249, 1259)], 6)

# ───────── 7장 ─────────
for n in (1307, 1309, 1321, 1323, 1345): ln(n)
scene('7-1', [CH(7, '옥상 → 교실'), TONE(None), img('s17'), *L(1265, 1291)], 7)
scene('7-2', [img('s22'), *L(1295, 1305),
    IF('item:key', [
        {'t': 'puzzle', 'id': 'p_lock', 'kind': 'useItem', 'title': '물탱크실 자물쇠', 'nohint': True,
         'label': opts(1311)[0], 'answer': 'key', 'wrong': []},
        *L(1313, 1319), SET('rescued')],
        [*L(1325, 1343), SET('failed')])], 7)
scene('7-3', [img('s03'), *L(1349, 1351),
    IF('f:rescued', [*para(strip_hdr(1353)), *L(1355, 1359)], [*para(strip_hdr(1361)), *L(1363, 1365)])], 7)
ac = opts(1381)
e_ok = [*L(1394, 1404), IF('f:rescued', para(strip_hdr(1406)), para(strip_hdr(1408))), *L(1410)]
eun = after(ln(1384))
eun_a, eun_b = eun.split(' (은비를 구하지 못했다면: ')
eun_b = eun_b.rstrip(')')
ln(1383); ln(1392)
scene('7-4', [*L(1369, 1371), explore('ex7_4', [pt('env7', 1373), pt('wrap7', 1375), pt('drawer7', 1377)],
                                       exit_label='모임을 연 사람을 고른다'),
    {'t': 'puzzle', 'id': 'p_host', 'kind': 'pick', 'title': '초대장을 보낸 사람', 'oneShot': True,
     'prompt': re.sub(r'^\*\*질문\*\*: ', '', ln(1379)), 'options': ac, 'answer': 2,
     'special': {'0': [IF('f:rescued', para(eun_a), para(eun_b))], '1': para(after(ln(1385))), '3': para(after(ln(1386)))},
     'wrong': [N('도윤은 창밖만 본다.')], 'ok': e_ok, 'hints': H(1388, 1390)}], 7)
ln(1387)
for n in (1424, 1426, 1427, 1428, 1429, 1430, 1431, 1433, 1434, 1436, 1444): ln(n)
lock = lambda n: re.sub(r'^🔒 [^—]+— ', '', [c.strip() for c in ln(n).strip('|').split('|')][2]).strip('*')
scene('7-5', [img('s23'), *L(1414, 1422), {'t': 'final', 'opts': [
    {'label': '이름을 부른다', 'act': 'call', 'c': 'K3&K5', 'lock': lock(1428), 'end': 'E1'},
    {'label': '이름을 지운다', 'act': 'erase', 'end': 'E2'},
    {'label': '담임의 이름을 적는다', 'act': 'write', 'c': 'K2&K11&K12&K15', 'lock': lock(1430), 'end': 'E3'},
    {'label': '이름을 부르고, 담임의 이름도 적는다', 'act': 'call', 'c': 'K2&K11&K12&K15&K16&K17', 'hide': True, 'end': 'H'},
]}], 7, last=True)

# 직전 장면 + 엔딩
scene('pre_call', [img('s23'), *L(1438, 1442)], 7, last=True)
scene('pre_write', [img('s04', 'chalk1'), *L(1446, 1446), img('s04', 'chalk2'), *L(1448, 1450)], 7, last=True)
for n in (1452, 1454, 1456, 1457, 1464, 1482, 1502, 1518, 1520, 1542, 1544, 1568, 1586): ln(n)
ENDS = {}
for n in (1458, 1459, 1460, 1461, 1462):
    c = [x.strip() for x in ln(n).strip('|').split('|')]
    ENDS[{'숨김': 'H'}.get(c[0], c[0])] = {'title': c[1], 'line': c[2]}
scene('E1', [img('s24'), mono(1466, 1480, True), {'t': 'ending', 'id': 'E1'}], 8, last=True)
scene('E2', [img('s25'), mono(1484, 1500, True), {'t': 'ending', 'id': 'E2'}], 8, last=True)
scene('E3', [img('s26'), mono(1504, 1516, True), {'t': 'ending', 'id': 'E3'}], 8, last=True)
e4v = {k: after(ln(n)).strip('*') for k, n in (('call', 1522), ('erase', 1523), ('write', 1524))}
scene('E4', [img('s27'), {'t': 'mono', 'lines': mono(1526, 1540)['lines'], 'first': e4v, 'ending': True}, {'t': 'ending', 'id': 'E4'}], 8, last=True)
scene('H', [img('s04', 'chalk2'), *L(1546, 1566), img('s28'), mono(1570, 1584, True), {'t': 'ending', 'id': 'H'}], 8, last=True)

CLUES = {}
for n in range(45, 62):
    c = [x.strip() for x in ln(n).strip('|').split('|')]
    CLUES[c[0]] = {'name': c[1], 'ch': int(c[2]), 'need': c[3]}

def desc_of(line):
    return re.sub(r'^.*?【가방】\s*[^—]*—\s*', '', ln(line)).strip()

ITEMS = {
    'attendance': {'name': '출석부', 'icon': 'i01', 'desc': desc_of(163), 'view': 'attendance'},
    'envelope': {'name': '초대장 봉투', 'icon': 'i02', 'desc': re.sub(r'^▶ \*\*[^*]+\*\* \([^)]*\) ', '', ln(165)).split(' 【')[0]},
    'note_top': {'name': '담임 수첩의 찢긴 장 (위 조각)', 'icon': 'i03', 'doc': Q(269, 269)},
    'note_bottom': {'name': '담임 수첩의 찢긴 장 (아래 조각)', 'icon': 'i03', 'doc': Q(990, 994)},
    'note_full': {'name': '담임 수첩의 찢긴 장', 'icon': 'i03', 'doc': Q(1011, 1017)},
    'cassette': {'name': '방송실 카세트', 'icon': 'i04', 'desc': '「교가 반주 (2006)」. 라벨 구석에 작은 숫자 「15」.',
                 'flip': {'label': '뒤집어 본다', 'steps': [{'t': 'x', 'label': k14[0], 'x': k14[1][0]['x']}, *k14[1][1:]]}},
    'remote': {'name': 'B의 리모컨', 'icon': 'i05', 'desc': ln(917).split('— ')[1]},
    'key': {'name': '창고 열쇠 (옥상)', 'icon': 'i06', 'desc': '머리 부분에 흰 페인트로 「옥」이라고 적혀 있다.'},
}

IMAGES = {}
IMG_TABLE = [('s01', 's01_title.png', '시작 화면'), ('s02', 's02_gate.png', '교문'), ('s03', 's03_classroom.png', '3학년 1반 교실'),
    ('s04', 's04_blackboard.png', '칠판'), ('s05', 's05_class_photo.png', '단체사진 액자'), ('s06', 's06_staffroom.png', '교무실'),
    ('s07', 's07_album.png', '졸업앨범'), ('s08', 's08_gym.png', '체육관'), ('s09', 's09_storage.png', '체육관 창고'),
    ('s10', 's10_memory_homeroom.png', '회상 — 종례'), ('s11', 's11_memory_storage_door.png', '회상 — 창고 문'),
    ('s12', 's12_memory_field.png', '회상 — 운동장'), ('s13', 's13_memory_stairs.png', '회상 — 별관 계단 아래'),
    ('s14', 's14_annex_entrance.png', '별관 입구'), ('s15', 's15_annex_stairs.png', '별관 계단'), ('s16', 's16_music_room.png', '음악실'),
    ('s17', 's17_broadcast_room.png', '방송실'), ('s18', 's18_true_music_room.png', '진짜 기억 — 음악실'),
    ('s19', 's19_true_stairs_top.png', '진짜 기억 — 계단 위'), ('s20', 's20_haram.png', '하람'),
    ('s21', 's21_true_stairs_bottom.png', '진짜 기억 — 계단 아래'), ('s22', 's22_rooftop.png', '옥상 물탱크실'),
    ('s23', 's23_final_classroom.png', '마지막 교실'), ('s24', 's24_end_e1.png', 'E1 호명'), ('s25', 's25_end_e2.png', 'E2 전학'),
    ('s26', 's26_end_e3.png', 'E3 비고란'), ('s27', 's27_end_e4.png', 'E4 빈 의자'), ('s28', 's28_end_hidden.png', '숨김 출석'),
    ('i01', 'i01_attendance.png', '출석부'), ('i02', 'i02_envelope.png', '초대장 봉투'), ('i03', 'i03_notebook_pages.png', '담임 수첩의 찢긴 장'),
    ('i04', 'i04_cassette.png', '방송실 카세트'), ('i05', 'i05_remote.png', 'B의 리모컨'), ('i06', 'i06_key.png', '창고 열쇠')]
for k, f, lab in IMG_TABLE:
    IMAGES[k] = {'file': f, 'label': lab}

story = {'title': '폐교 동창회', 'scenes': SC, 'clues': CLUES, 'items': ITEMS, 'images': IMAGES, 'endings': ENDS,
         'names': NAMES, 'overlays': {'chalk1': Q(235, 235), 'chalk2': Q(235, 235) + Q(1448, 1448)},
         'attendanceMark': {'k3': '전출 11.17'}}
js = '/* 자동 생성: tools/build_story.py — 직접 고치지 말 것 */\n(function(r){var S=' + json.dumps(story, ensure_ascii=False) + \
     ';if(typeof module!=="undefined")module.exports=S;else r.STORY=S;})(this);\n'
open(OUT, 'w', encoding='utf-8').write(js)

# 대사 반영 점검: 게임 구간(65~1586줄) 중 쓰이지 않은 비어 있지 않은 줄
miss = [n for n in range(65, 1587) if RAW[n - 1].strip() and n not in USED and not RAW[n - 1].startswith('#')]
print('scenes', len(SC), 'bytes', len(js))
print('UNUSED LINES:', miss)
