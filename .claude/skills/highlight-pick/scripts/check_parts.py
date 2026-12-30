# 레포 루트에서 실행한다. 사용: check_parts.py <묶음.tsv> <결과 폴더> [gameId...]  핵심까지 초·구간·겹침을 계산하고 실제 단어를 보여 준다. 어긋나면 !!
import json,os,sys
s=lambda t:sum(int(x)*60**i for i,x in enumerate(reversed(str(t).split(':'))))
rows=[l.rstrip('\r\n').split('\t') for l in open(sys.argv[1],encoding='utf-8') if l.strip()]; only=set(sys.argv[3:]); bad=n=five=0
import difflib,re
for g in dict.fromkeys(r[1] for r in rows):
    if only and g not in only: continue
    f=f'{sys.argv[2]}/{g}.json'
    if not os.path.exists(f): print('없음',g); continue
    j=json.load(open(f,encoding='utf-8')); j=j['games'][0] if 'games' in j else j; v=j['videoId']; r=next(x for x in rows if x[1]==g and x[0]==v); a,b=s(r[2]),s(r[3])
    p=next(q for q in(f'work/trial/asr/{v}.{g}.json',f'work/trial/asr/{v}.json') if os.path.exists(q) and [int(x) for x in json.load(open(q,encoding='utf-8'))['game']]==[a,b])
    W=[w for x in json.load(open(p,encoding='utf-8'))['segments'] for w in x.get('words',[]) if 'start' in w]; ks=[]
    print(f"\n== {j.get('name',g)} {v}")
    for i,c in enumerate(j['candidates'],1):
        k=[l for l in c['lines'] if l.get('key')]; st=s(c['start']); kt=s(k[0]['t']); d=kt-st; n+=1; five+=d<=5
        near=''.join(w['word'] for w in W if kt-2<=w['start']<=kt+8); q=re.sub(r'\W','',k[0]['text']); m=difflib.SequenceMatcher(None,q,re.sub(r'\W','',near)); cov=sum(x.size for x in m.get_matching_blocks())/max(1,len(q))
        e=[x for x,y in(('핵심줄',len(k)!=1),('길이',not 0<d<=10),('구간',not a<=st<=b),('겹침',any(abs(kt-o)<=60 for o in ks)),(f'대사 일치 {cov:.0%}',cov<.6)) if y]; ks.append(kt); bad+=bool(e)
        print(f"{i}) {c['start']} {d}초 {c.get('src')} {c.get('flags') or ''} {'!! '+', '.join(e) if e else ''}\n   {c['title']}\n   핵심: {k[0]['text']}\n   실제: "+' '.join((f"[{int(w['start'])-st}]" if z%6==0 else '')+w['word'] for z,w in enumerate([w for w in W if st-3<=w['start']<=kt+14])))
print(f'\n후보 {n}, 5초 이하 {five}, 확인할 것 {bad}')
