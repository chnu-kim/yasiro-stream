"""판정용 대본: 받아쓰기를 줄 단위로 줄이고 줄마다 웃음·비명·욕·시청자 클립 표시를 붙인다. 판정하는 쪽이 처음부터 끝까지 읽는다.

사용: python make_script.py <work_dir> <묶음.tsv> <결과 폴더>     결과: <결과 폴더>/<key>.txt
표시: 〔웃음〕〔비명〕 = 전용 판별기 확률 0.9 이상(selection/final_*.npz에 있는 영상만), 〔욕〕 = 받아쓰기, 〔클립 "제목" 조회〕 = 오디오로 위치를 확인한 클립
"""
import glob, json, os, re, sys
import numpy as np
W, tsv, out = sys.argv[1:4]
SW = re.compile(r'씨발|시발|씨팔|ㅅㅂ|존나|좆|병신|지랄|새끼|미친|개새|꺼져|뒤질|뒤져|닥쳐')
sec = lambda t: sum(int(x) * 60 ** i for i, x in enumerate(reversed(t.split(':'))))
h = lambda t: f'{int(t)//3600}:{int(t)%3600//60:02d}:{int(t)%60:02d}'
os.makedirs(out, exist_ok=True)
Z = {}
for p in sorted(glob.glob(f'{W}/selection/final_*.npz')) + sorted(glob.glob(f'{W}/selection/extra_*.npz')):
    n = 'laugh' if 'laugh' in os.path.basename(p) else 'scream'; Z.setdefault(n, []).append(np.load(p))
for l in open(tsv, encoding='utf-8'):
    if not l.strip() or l.startswith('#'): continue
    v, g, a, b = l.rstrip('\r\n').split('\t')[:4]; a, b = sec(a), sec(b)
    f = next((p for p in (f'{W}/trial/asr/{v}.{g}.json', f'{W}/trial/asr/{v}.json') if os.path.exists(p)
              and [int(x) for x in json.load(open(p, encoding='utf-8'))['game']] == [a, b]), None)
    if not f: print(v, g, '받아쓰기 아직 없음'); continue
    key = os.path.basename(f)[:-5]
    tr = {n: next((z[v].astype(float) for z in zs if v in z.files), None) for n, zs in Z.items()}
    clips = {}
    for p in glob.glob(f'{W}/trial/clips/{v}*.json'):
        for c in json.load(open(p, encoding='utf-8')):
            if c.get('ok'): clips[c['clipUID']] = c
    ws = [w for s in json.load(open(f, encoding='utf-8'))['segments'] for w in s.get('words', []) if 'start' in w]
    rows, cur = [], []
    for w in ws:
        if cur and (w['start'] - cur[-1]['start'] > 2.5 or len(cur) >= 14 or re.search(r'[.?!]$', cur[-1]['word']) and len(cur) >= 5):
            rows.append(cur); cur = []
        cur.append(w)
    if cur: rows.append(cur)
    res = [f'# {g} {v} {h(a)}~{h(b)}  웃음·비명 표시: {"있음" if any(x is not None for x in tr.values()) else "없음(자료 없는 영상)"}']
    shown = set()
    for i, r in enumerate(rows):
        t0 = r[0]['start']; t1 = min(rows[i+1][0]['start'] if i + 1 < len(rows) else t0 + 6, t0 + 12); m = ''
        for n, k in (('laugh', '웃음'), ('scream', '비명')):
            z = tr.get(n)
            if z is not None and int(t0) < len(z) and z[int(t0):int(t1) + 1].max(initial=0) >= .9: m += f'〔{k}〕'
        if any(SW.search(w['word']) for w in r): m += '〔욕〕'
        for u, c in clips.items():
            if u not in shown and c['start'] <= t1 and c['end'] >= t0: shown.add(u); m += f'〔클립 "{c["title"]}" 조회 {c["readCount"]}, {h(c["start"])}~{h(c["end"])}〕'
        res.append(f'{h(t0)} {" ".join(w["word"] for w in r)} {m}'.rstrip())
    open(f'{out}/{key}.txt', 'w', encoding='utf-8').write('\n'.join(res) + '\n')
    print(key, '줄', len(rows), '글자', sum(map(len, res)), '클립', len(shown), {k: sum(f'〔{k}〕' in x for x in res) for k in ('웃음', '비명', '욕')})
