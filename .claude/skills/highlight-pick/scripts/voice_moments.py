"""비명·웃음(야시로 방송으로 맞춘 판별기)·욕이 몰린 장면을 게임 구간에서 뽑아 대사와 함께 적는다. 후보 묶음(<key>.v2.txt)의 보조 자료.

사용: python voice_moments.py <work_dir> <묶음.tsv>      결과: trial/packets/<key>.voice.txt
자료: selection/final_{laugh,scream}.npz(초당 확률), 욕은 받아쓰기에서 센다. 확률 자료가 없는 영상은 욕만 쓰고 그렇게 적는다.
쓰임: 순위 근거로는 약하다(2026-12-30, 고른 34개로 재 보니 '늘 1위' 21개 > 신호 최고 10개). 후보 묶음이 놓친 장면을 찾는 데 쓴다
      (강한 웃음·비명 중 그때 후보에 든 것은 16~19%). 잡담·채팅·후원에 웃은 것도 섞이니 대사를 읽고 게임 장면만 쓴다.
"""
import json, os, re, sys
import numpy as np
W, tsv = sys.argv[1], sys.argv[2]
SW = re.compile(r'씨발|시발|씨팔|ㅅㅂ|존나|좆|병신|지랄|새끼|미친|개새|꺼져|뒤질|뒤져|닥쳐')
sec = lambda t: sum(int(x) * 60 ** i for i, x in enumerate(reversed(t.split(':'))))
h = lambda t: f'{int(t)//3600}:{int(t)%3600//60:02d}:{int(t)%60:02d}'
rows = [l.rstrip('\r\n').split('\t') for l in open(tsv, encoding='utf-8') if l.strip() and not l.startswith('#')]
Z = {n: [np.load(p) for p in (f'{W}/selection/final_{n}.npz', f'{W}/selection/extra_{n}.npz') if os.path.exists(p)] for n in ('laugh', 'scream')}
for v, g, a, b, *_ in rows:
    a, b = sec(a), sec(b)
    f = next((p for p in (f'{W}/trial/asr/{v}.{g}.json', f'{W}/trial/asr/{v}.json') if os.path.exists(p)
              and [int(x) for x in json.load(open(p, encoding='utf-8'))['game']] == [a, b]), None)
    if not f: print(v, g, '받아쓰기 아직 없음'); continue
    key = os.path.basename(f)[:-5]
    ws = [w for s in json.load(open(f, encoding='utf-8'))['segments'] for w in s.get('words', []) if 'start' in w]
    tr = {}
    for n, zs in Z.items():
        for z in zs:
            if v in z.files: tr[n] = z[v].astype(float)
    sw = np.zeros(b + 60)
    for w in ws:
        if SW.search(w['word']) and w['start'] < b: sw[int(w['start'])] += 1
    out = [f'# {g} {v} {h(a)}~{h(b)}  비명·웃음 판별기: {"있음" if tr else "없음(욕만)"}']
    for n, z, k, need in [('웃음', tr.get('laugh'), 12, 4), ('비명', tr.get('scream'), 12, 4), ('욕', sw, 8, 2)]:
        if z is None: continue
        s = np.convolve(z, np.ones(15), 'same')[:b]; s[:a] = 0; got = []
        while len(got) < k and s.max() >= need:
            i = int(s.argmax()); got.append((s[i], i)); s[max(0, i - 45):i + 45] = 0
        out.append(f'\n## {n}이 몰린 곳 {len(got)}개 (센 순)')
        for sc, i in got:
            t = ' '.join(w['word'] for w in ws if i - 22 <= w['start'] <= i + 14)
            out.append(f'- {h(i)} (세기 {sc:.1f}) [{h(max(0, i-22))}~] {t}')
    os.makedirs(f'{W}/trial/packets', exist_ok=True)
    open(f'{W}/trial/packets/{key}.voice.txt', 'w', encoding='utf-8').write('\n'.join(out) + '\n')
    print(key, '줄', len(out), '판별기', list(tr))
