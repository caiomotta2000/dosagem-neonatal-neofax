import re,json
mons=json.load(open('raw.json'))
NUM=r'(\d+(?:\.\d+)?)'
def fl(x): return float(x)

def clean(s):
    s=re.sub(r'(\w)-\s+(\w)',lambda m:m.group(1)+m.group(2),s)
    return re.sub(r'\s+',' ',s).strip()

def strip_refs(s):
    # trailing reference numbers like " 1 , 2 ." or "10,12,13 ."
    refs=[]
    def rep(m):
        refs.extend(int(x) for x in re.findall(r'\d+',m.group(0)));return m.group(1) if m.group(1) else ''
    s2=re.sub(r'(\.|;|\))?\s+(\d{1,3}(?:\s*,\s*\d{1,3})*)\s*(?=\.|;|$|\s[A-Z(])', lambda m: ref_rep(m,refs), s)
    return s2,refs
def ref_rep(m,refs):
    nums=[int(x) for x in re.findall(r'\d+',m.group(2))]
    refs.extend(nums); return (m.group(1) or '')
# safer ref extraction: numbers followed by space+period/end, not followed by unit
REF=re.compile(r'(?<=[\w\)\.%])\s+((?:\d{1,3}\s*,\s*)*\d{1,3})\s*(?=\s*\.(?:\s|$)|\s*;|\s*$)')
def get_refs(s):
    refs=[]
    def rep(m):
        refs.extend(int(x) for x in re.findall(r'\d+',m.group(1))); return ''
    out=REF.sub(rep,s)
    return out,sorted(set(refs))

UNITS=r'(mg|mcg|micrograms?|g|grams?|units?|international units|IU|mEq|mmol|mL|ng|nanograms?|million units|mOsm|kcal|mL)'
DOSE=re.compile(NUM+r'(?:\s*(?:to|-|–)\s*'+NUM+r')?\s*'+UNITS+r'\s*/\s*kg(?:\s*/\s*(dose|day|hour|hr|h|minute|min|week|month|24 hours))?',re.I)
def doses(s):
    out=[]
    for m in DOSE.finditer(s):
        lo=fl(m.group(1)); hi=fl(m.group(2)) if m.group(2) else None
        u=m.group(3); per=(m.group(4) or '').lower()
        per={'hr':'hour','h':'hour','min':'minute','24 hours':'day'}.get(per,per)
        ctx=s[max(0,m.start()-40):m.start()].lower()
        if re.search(r'(less than|greater than|output|more than|<|>)\s*$',ctx): continue
        aft=s[m.end():m.end()+30].lower()
        kind='max' if re.search(r'(up to|doses as high as|have been reported)\s*$',ctx) else 'load' if ('loading' in aft.split(',')[0].split(';')[0] or ('loading' in ctx and 'then' not in ctx.split('loading')[-1])) else ('max' if re.search(r'max(imum)?[^.;]{0,20}$',ctx) else '')
        out.append(dict(lo=lo,hi=hi,unit=u,per=per,kind=kind,txt=m.group(0)))
    return out
FREQ=[(r'every\s+'+NUM+r'\s*(?:to|-)\s*'+NUM+r'\s*hours',lambda m:(fl(m.group(1)),fl(m.group(2)))),
      (r'every\s+'+NUM+r'\s*hours',lambda m:(fl(m.group(1)),None)),
      (r'(?<!\w)q\s?'+NUM+r'\s?h',lambda m:(fl(m.group(1)),None)),
      (r'twice daily|two times daily|2 times daily',lambda m:(12.0,None)),
      (r'three times daily|3 times daily',lambda m:(8.0,None)),
      (r'four times daily|4 times daily',lambda m:(6.0,None)),
      (r'once daily|once a day|every day|\bdaily',lambda m:(24.0,None))]
def freq(s):
    for p,f in FREQ:
        m=re.search(p,s,re.I)
        if m:
            a,b=f(m); return dict(h=a,h2=b,txt=m.group(0))
    return None

# ---- conditions
W=r'(weeks?|days?|months?|hours?)'
def var_for(unit,after,before,lo,mt=''):
    for a in (mt.lower(), after.lower()[:30], before.lower()):
        if re.search(r'postmenstrual|pma|corrected',a): return 'PMA'
        if re.search(r'chronolog|postnatal|pna|of age|\bold\b|of life|after birth|days of age',a): return 'PNA'
        if re.search(r'gestation|\bga\b|preterm|\bterm\b',a) and unit.startswith('week'): return 'GA'
    a=(after+' '+before).lower()
    if re.search(r'postmenstrual|pma|corrected',a): return 'PMA'
    if re.search(r'gestation|\bga\b|weeks\' gest|preterm|term',a) and unit.startswith('week'): return 'GA'
    if re.search(r'postnatal|pna|of age|old|chronolog|of life|birth|after birth|days of age',a): return 'PNA'
    if unit.startswith('week') and lo is not None and lo>=22: return 'GA'
    return 'PNA'
def conv(v,unit,var):
    if v is None: return None
    if var=='PNA':
        if unit.startswith('week'): return v*7
        if unit.startswith('month'): return v*30.4
        if unit.startswith('hour'): return v/24
    return v
PAT=[
 # birth to (less than) N unit
 (r'\bbirth\s+(?:to|through|until)\s+(less than\s+|under\s+)?'+NUM+r'\s*'+W, lambda m:(0,True,fl(m.group(2)),not m.group(1),m.group(3))),
 (r'(?:between\s+)?'+NUM+r'\s*'+W+r'?\s*(?:to|through|and|-|–)\s+(less than\s+|younger than\s+)?'+NUM+r'\s*'+W, lambda m:(fl(m.group(1)),True,fl(m.group(4)),not m.group(3),m.group(5))),
 (r'(?:less than|younger than|under|<)\s*'+NUM+r'\s*'+W, lambda m:(None,True,fl(m.group(1)),False,m.group(2))),
 (r'(?:≤|up to)\s*'+NUM+r'\s*'+W, lambda m:(None,True,fl(m.group(1)),True,m.group(2))),
 (r'(?:older than|more than|greater than|>)\s*'+NUM+r'\s*'+W, lambda m:(fl(m.group(1)),False,None,True,m.group(2))),
 (r'(?:≥|at least)\s*'+NUM+r'\s*'+W, lambda m:(fl(m.group(1)),True,None,True,m.group(2))),
 (NUM+r'\s*'+W+r'\s*(?:of age\s+|of gestation\s+|gestational age\s+|gestation\s+|postnatal age\s+|postmenstrual age\s+|old\s+|PMA\s+|GA\s+)?(?:or|and)\s+(?:older|more|greater|above)', lambda m:(fl(m.group(1)),True,None,True,m.group(2))),
 (NUM+r'\s*'+W+r'\s*(?:of age\s+|of gestation\s+|gestational age\s+|gestation\s+|postnatal age\s+|postmenstrual age\s+|old\s+|PMA\s+|GA\s+)?(?:or|and)\s+(?:younger|less|under|fewer)', lambda m:(None,True,fl(m.group(1)),True,m.group(2))),
]
def age_conds(s):
    out=[];used=[]
    for p,f in PAT:
        for m in re.finditer(p,s,re.I):
            if any(not(m.end()<=a or m.start()>=b) for a,b in used): continue
            lo,loi,hi,hii,unit=f(m)
            if unit is None: continue
            unit=unit.lower()
            if unit.startswith('hour') and 'every' in s[max(0,m.start()-12):m.start()].lower(): continue
            pre=s[max(0,m.start()-12):m.start()].lower()
            if re.search(r'every|for|over|within|after|duration|least|q$',pre) and not re.search(r'birth',pre): 
                if not re.search(r'of age|old|gestation|postnatal|postmenstrual|pma|ga\b',s[m.end():m.end()+30],re.I): continue
            after=s[m.end():m.end()+40]; before=s[max(0,m.start()-30):m.start()]
            # skip durations: "for 7 days", "x days of therapy"
            if re.match(r'\s*(of therapy|of treatment|course|duration)',after,re.I): continue
            var=var_for(unit,after,before,lo if lo is not None else hi,m.group(0))
            if unit.startswith('hour') and not re.search(r'of age|of life|old|after birth|postnatal',after[:25]+m.group(0),re.I): continue
            used.append((m.start(),m.end()))
            out.append(dict(var=var,min=conv(lo,unit,var),minInc=loi,max=conv(hi,unit,var),maxInc=hii,txt=m.group(0).strip()))
    return out
WU=r'(kg|g|grams|kilograms)\b'
WPAT=[
 (r'(?<![/\w])'+NUM+r'\s*(?:to|-|–)\s*(less than\s+)?'+NUM+r'\s*'+WU, lambda m:(fl(m.group(1)),True,fl(m.group(3)),not m.group(2),m.group(4))),
 (r'(?:less than|under|<|weighing less than|below)\s*'+NUM+r'\s*'+WU, lambda m:(None,True,fl(m.group(1)),False,m.group(2))),
 (r'(?:≤)\s*'+NUM+r'\s*'+WU, lambda m:(None,True,fl(m.group(1)),True,m.group(2))),
 (r'(?:more than|greater than|over|>|weighing more than)\s*'+NUM+r'\s*'+WU, lambda m:(fl(m.group(1)),False,None,True,m.group(2))),
 (r'(?:≥|at least)\s*'+NUM+r'\s*'+WU, lambda m:(fl(m.group(1)),True,None,True,m.group(2))),
 (r'(?<![/\w.])'+NUM+r'\s*'+WU+r'\s*(?:or|and)\s+(?:more|greater|above|heavier)', lambda m:(fl(m.group(1)),True,None,True,m.group(2))),
 (r'(?<![/\w.])'+NUM+r'\s*'+WU+r'\s*(?:or|and)\s+(?:less|under|below)', lambda m:(None,True,fl(m.group(1)),True,m.group(2))),
]
def wt_conds(s):
    out=[];used=[]
    for p,f in WPAT:
        for m in re.finditer(p,s,re.I):
            if any(not(m.end()<=a or m.start()>=b) for a,b in used): continue
            pre=s[max(0,m.start()-6):m.start()]
            if re.search(r'(mg|mcg|units?|mL|/)\s*$',pre): continue
            lo,loi,hi,hii,u=f(m)
            # must look like body weight context
            k=1 if u.lower().startswith('k') else 0.001
            if (lo or 0)*k>10 or (hi or 0)*k>10: continue
            used.append((m.start(),m.end()))
            out.append(dict(var='WT',min=lo*k if lo is not None else None,minInc=loi,max=hi*k if hi is not None else None,maxInc=hii,txt=m.group(0).strip()))
    return out
MAXABS=re.compile(r'max(?:imum)?(?: dose| dosage| daily dose)?(?: of)?:?\s*'+NUM+r'(?:\s*(?:to|-)\s*'+NUM+r')?\s*(mg|mcg|g|units|mL|mEq|mmol)(?!\s*/\s*kg)(?:\s*/\s*(dose|day|24 hours))?',re.I)

HEAD_STOP=re.compile(r'^(Dose Adjustments?|Renal impairment|Hepatic impairment)',re.I)
def paragraphs(lines):
    paras=[];cur=None
    for p,l in lines:
        if not l.strip():
            if cur: paras.append(cur);cur=None
            continue
        st=l.strip()
        if cur is None: cur=[p,st,len(l.rstrip())]; continue
        # continuation if previous line long (wrapped)
        if cur[2]>=78 or st[:1] in '.,;)' or re.fullmatch(r'[\d ,.]+',st): cur[1]+=' '+st; cur[2]=len(l.rstrip())
        else: paras.append(cur);cur=[p,st,len(l.rstrip())]
    if cur: paras.append(cur)
    return paras

def is_table_block(lines):
    return False

def parse_tables(lines):
    """find tables with PMA column; return list of (start_idx,end_idx,rows)"""
    tabs=[]
    i=0
    while i<len(lines):
        p,l=lines[i]
        if re.match(r'^\s{1,}(PMA|Postmenstrual|Gestational Age|GA)\b',l) and re.search(r'\s{3,}\S',l.strip()):
            hdr=[l]; j=i+1
            # header continuation lines
            while j<len(lines) and lines[j][1].strip() and not re.search(r'\d',lines[j][1]): hdr.append(lines[j][1]); j+=1
            rows=[];k=j
            while k<len(lines):
                ll=lines[k][1]
                if not ll.strip(): k+=1; 
                else:
                    if re.match(r'^\s{1,}\S',ll) and (re.search(r'\d|ALL',ll)) and not re.match(r'^\s*[†*]',ll) and re.search(r'\S\s{3,}\S',ll.strip()+' ') :
                        rows.append((lines[k][0],ll)); k+=1
                    elif re.match(r'^\s{1,}\S',ll) and re.search(r'\d|ALL',ll) and len(ll.strip())<25:
                        rows.append((lines[k][0],ll)); k+=1
                    else: break
            if rows: tabs.append((i,k,hdr,rows))
            i=k
        else: i+=1
    return tabs

def band(s,unit_default):
    s=s.strip()
    m=re.match(r'^(≤|<|≥|>)\s*'+NUM,s)
    if m:
        v=fl(m.group(2));o=m.group(1)
        return {'≤':(None,True,v,True),'<':(None,True,v,False),'≥':(v,True,None,True),'>':(v,False,None,True)}[o]
    if re.match(r'^ALL',s,re.I): return (None,True,None,True)
    c=age_conds(s+' '+unit_default if not re.search(W,s) else s)
    if c: x=c[0]; return (x['min'],x['minInc'],x['max'],x['maxInc'],x['var'])
    m=re.match(r'^'+NUM+r'\s*(?:to|-|–)\s*'+NUM,s)
    if m: return (fl(m.group(1)),True,fl(m.group(2)),True)
    return None

def table_struct(hdr,rows):
    h=' '.join(hdr)
    cols=[c.strip() for c in re.split(r'\s{3,}',hdr[0].strip())]
    out=[];curPMA=None
    for p,l in rows:
        indent=len(l)-len(l.lstrip())
        cells=[c.strip() for c in re.split(r'\s{3,}',l.strip())]
        if indent>15 and curPMA is not None and len(cells)<len(cols): cells=[None]+cells
        if cells[0] is None: pma=curPMA
        else: pma=band(cells[0],'weeks'); curPMA=pma
        pna=band(cells[1],'days') if len(cells)>1 and cells[1] else None
        rest=cells[2:]
        out.append(dict(page=p,raw=l.strip(),pma=pma[:4] if pma else None,pna=pna[:4] if pna else None,rest=rest))
    ok=len(out)>=2 and all(r['pma'] for r in out)
    raw='\n'.join([x.rstrip() for x in hdr]+[l.rstrip() for _,l in rows])
    return dict(cols=cols,header=clean(h),rows=out,ok=ok,raw=raw)

res=[]
for m in mons:
    lines=m['dose']
    tabs=parse_tables(lines)
    skip=set()
    items=[]
    tabmap={}
    for (a,b,hdr,rows) in tabs:
        ts=table_struct(hdr,rows)
        if ts['ok']:
            for x in range(a,b): skip.add(x)
            tabmap[a]=ts
    # generic indented table runs
    i=0
    while i<len(lines):
        if i not in skip and lines[i][1].startswith('  ') and lines[i][1].strip():
            j=i;nb=0;gap=False
            while j<len(lines) and (not lines[j][1].strip() or lines[j][1].startswith('  ')):
                if lines[j][1].strip(): nb+=1; gap|=bool(re.search(r'\S\s{3,}\S',lines[j][1]))
                j+=1
            if nb>=2 and gap:
                st=[k for k in tabmap if i<=k<j]
                rawt='\n'.join(l.rstrip() for _,l in lines[i:j] if l.strip())
                if st: tabmap[st[0]]['raw']=rawt; tabmap.setdefault(i,None)
                else: tabmap[i]=dict(cols=[],header='',rows=[],ok=False,raw=rawt,page=lines[i][0])
                if st and st[0]!=i: tabmap[i]=tabmap.pop(st[0])
                for x in range(i,j): skip.add(x)
            i=j
        else: i+=1
    tabmap={k:v for k,v in tabmap.items() if v}
    seg=[];
    blocks=[]
    buf=[]
    for i,(p,l) in enumerate(lines):
        if i in tabmap:
            if buf: blocks.append(('p',buf)); buf=[]
            blocks.append(('t',tabmap[i]))
        if i in skip: continue
        buf.append((p,l))
    if buf: blocks.append(('p',buf))
    for kind,b in blocks:
        if kind=='t':
            items.append(dict(type='table',page=b['rows'][0]['page'] if b['rows'] else b.get('page'),table=b)); continue
        for p,txt,_ in paragraphs(b):
            txt=clean(txt)
            if txt in ('Dose','Dosing/ Administration','See related') : continue
            body,refs=get_refs(txt)
            dbody=re.split(r'\b(?:in combination with|combined with|with concomitant|coadministered with)\b',body)[0]
            ds=doses(dbody); fq=freq(dbody)
            cb=re.split(r'Duration',body)[0] or body
            ac=age_conds(cb); wc=wt_conds(cb)
            if re.search(r'duration|discontinue|continue until|days of therapy|course',body,re.I) and not ds: ac=[]
            mx=[dict(txt=x.group(0)) for x in MAXABS.finditer(body)]
            short=len(body)<90 and not ds
            if short and (ac or wc) : t='cond'
            elif short and not re.search(r'\d',body) and not body.endswith('.'): t='heading'
            elif ds: t='dose'
            else: t='note'
            if HEAD_STOP.match(body): t='heading' if len(body)<40 else 'note'
            items.append(dict(type=t,page=p,text=body,refs=refs,doses=ds,freq=fq,conds=ac+wc,maxabs=mx))
    usedrefs=sorted({r for it in items for r in it.get('refs',[])})
    res.append(dict(name=m['name'],boxed=m['boxed'],pages=[m['page_start'],m['page_end']],items=items,refs={str(k):m['refs'].get(k) or m['refs'].get(str(k)) for k in usedrefs}))
for r in res:
    for it in r['items']:
        for k in ('doses','conds','maxabs','refs'):
            if k in it and not it[k]: del it[k]
        if it.get('freq') is None: it.pop('freq',None)
        for d in it.get('doses',[]):
            for k in list(d):
                if d[k] in (None,''): del d[k]
        if it['type']=='table':
            for row in it['table']['rows']: row.pop('raw',None)
json.dump(res,open('neofax_dose.json','w'),ensure_ascii=False,separators=(',',':'))
print(len(res), len(json.dumps(res,ensure_ascii=False)))
from collections import Counter
print(Counter(it['type'] for r in res for it in r['items']))
print(sum(1 for r in res if not any(it['type']=='dose' for it in r['items'])))

# ---------- Administration / concentrations
raw={m['name']+str(m['page_start']):m for m in mons}
CONC=re.compile(NUM+r'(?:\s*(?:to|-|–)\s*'+NUM+r')?\s*(mg|mcg|micrograms?|g|units?|international units|mEq|mmol|million units)\s*(?:per|/)\s*(?:1\s*)?mL',re.I)
ROUTES=r'^(Intravenous|Intramuscular|Subcutaneous|Oral|Rectal|Intranasal|Inhalation|Intratracheal|Topical|Ophthalmic|Sublingual|Enteral|Intraosseous|Nebulized|Intravenous infusion|Continuous infusion|Intermittent infusion|IV|IM|Endotracheal|Buccal|Intrathecal|Intravitreal|Otic|Transdermal)\b'
INF=re.compile(r'over\s+(?:a period of\s+)?(?:at least\s+)?'+NUM+r'(?:\s*(?:to|-)\s*'+NUM+r')?\s*(minutes?|min|hours?)',re.I)
def tag_for(sent):
    s=sent.lower()
    if 'standard concentration' in s: return 'padrao'
    if re.search(r'maximum (final )?concentration|not to exceed|should not exceed|max(imum)? conc',s): return 'max'
    if re.search(r'availab|vial|supplied|commercially|ampul|injection contains|solution contain',s): return 'comercial'
    if re.search(r'stab|stored|storage|room temperature|refrigerat',s): return 'estabilidade'
    if re.search(r'dilute|diluted|dilution|final concentration|prepare',s): return 'diluicao'
    return 'citada'
def sentences(t):
    return re.split(r'(?<=[a-z\)\]0-9])\.\s+(?=[A-Z•])|•',t)
for r,m in zip(res,mons):
    adm=[];concs=[];route='';sect=''
    paras=paragraphs(m['admin'][1:]) if m['admin'] else []
    for p,txt,_ in paras:
        txt=clean(txt); body,refs=get_refs(txt)
        if re.match(r'^(Preparation|Administration)$',body): sect=body; route=''; adm.append(dict(type='heading',page=p,text=body)); continue
        if (re.match(ROUTES,body) or re.search(r'\b(IV|IM|intravenous|intramuscular|oral)\b',body,re.I) and not re.search(r'[.;:\d]',body)) and len(body)<45: route=body; adm.append(dict(type='route',page=p,text=body)); continue
        it=dict(type='text',page=p,text=body,route=route,sect=sect)
        if refs: it['refs']=refs
        inf=[x.group(0) for x in INF.finditer(body)]
        if inf: it['inf']=inf
        adm.append(it)
        for sen in sentences(body):
            for c in CONC.finditer(sen):
                u=c.group(3); u='mcg' if u.lower().startswith('micro') else u
                d=dict(v=fl(c.group(1)),unit=u,tag=tag_for(sen),route=route,page=p,txt=clean(sen)[:260])
                if c.group(2): d['v']=fl(c.group(2)); d['faixa']=c.group(1)+'–'+c.group(2)
                if d['tag']=='padrao' and not re.search(r'oral',route,re.I): d['route']='IV'
                # weight conds near the concentration within same sentence
                wc=wt_conds(sen)
                if wc and d['tag']=='padrao':
                    # pick the weight cond closest after the concentration
                    after=sen[c.end():]
                    w2=wt_conds(after[:80])
                    if w2: d['conds']=w2[:1]
                if refs: d['refs']=refs
                concs.append(d)
    for p,txt in m.get('avail_full',[]):
        body,refs=get_refs(clean(txt))
        for c in CONC.finditer(body):
            u=c.group(3); u='mcg' if u.lower().startswith('micro') else u
            concs.append(dict(v=fl(c.group(1)),unit=u,tag='comercial',route='',page=p,txt=body[:260]))
        adm.append(dict(type='text',page=p,text=body,route='',sect='Available'))
    r['admin']=adm; r['concs']=concs
    for k in list(r['refs']): pass
    # add admin refs to drug refs
    allrefs={x for it in adm for x in it.get('refs',[])}
    for x in allrefs:
        v=m['refs'].get(str(x)) or m['refs'].get(x)
        if v: r['refs'][str(x)]=v
json.dump(res,open('neofax_dose.json','w'),ensure_ascii=False,separators=(',',':'))
print('admin', sum(1 for r in res if r['admin']), 'concs', sum(len(r['concs']) for r in res), sum(1 for r in res if any(c['tag']=='padrao' for c in r['concs'])))
