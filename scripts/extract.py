import re,json
t=open('neofax.txt').read(); pages=t.split('\f')
starts=[i for i,p in enumerate(pages) if p.lstrip().startswith('NEONATAL DRUG MONOGRAPH')]
mons=[]
for k,s in enumerate(starts):
    e=starts[k+1] if k+1<len(starts) else len(pages)
    lines=[]
    for pi in range(s,e):
        for ln in pages[pi].split('\n'): lines.append((pi+1,ln))
    name=[l for _,l in lines[1:] if l.strip()][0]
    bw='Boxed Warning' in name
    name=re.sub(r'\s+Boxed Warning','',name).strip()
    txt=[l for _,l in lines]
    def idx(pat,start=0):
        for i in range(start,len(txt)):
            if re.match(pat,txt[i]): return i
        return None
    d=idx(r'^Dose\s*$') 
    if d is None: d=idx(r'^Dose\b')
    u=idx(r'^Uses\b',d or 0)
    adm=idx(r'^Administration\b', u or 0)
    adm_end=idx(r'^(Medication Safety|MEDICATION SAFETY|Mechanism|Uses\b|Dose\b|References|Pharmacology|Adverse Effects|Monitoring|Adverse|Black Box|Contraindications|Precautions|Monitoring|Special Considerations|Solution Compatibility)',(adm or 0)+1) if adm else None
    r=idx(r'^References\s*$')
    refs={}
    if r is not None:
        cur=None
        for _,l in lines[r+1:]:
            m=re.match(r'^\s*(\d{1,3})\.\s+(.*)',l)
            if m: cur=int(m.group(1)); refs[cur]=m.group(2).strip()
            elif cur and l.strip(): refs[cur]+=' '+l.strip()
        refs={k:re.sub(r'(\w)- (\w)',r'\1\2',v)[:400] for k,v in refs.items()}
    dose=lines[d:u] if d is not None else []
    admin=lines[adm:adm_end] if adm is not None else []
    avail_full=[]
    for i,(p,l) in enumerate(lines):
        if re.match(r'^\s*Available\b',l):
            blk=[l]
            for _,l2 in lines[i+1:i+5]:
                if not l2.strip(): break
                blk.append(l2)
            avail_full.append((p,' '.join(x.strip() for x in blk)))
    mons.append(dict(avail_full=avail_full,name=name,boxed=bw,page_start=s+1,page_end=e,dose=dose,admin=admin[:400],refs=refs))
json.dump(mons,open('raw.json','w'))
print(len(mons), sum(1 for m in mons if not m['dose']), [m['name'] for m in mons if not m['dose']][:20])
import statistics
print(statistics.mean(len(m['dose']) for m in mons), max(len(m['dose']) for m in mons))
print(sum(len(''.join(l for _,l in m['dose'])) for m in mons))
