"""Explainable lexical TF-IDF similarity, not an embedding model."""
import json
import math
import re
from collections import Counter
from pathlib import Path
from fastapi import APIRouter, Request
from .app import connect
from .documents import find, public

router=APIRouter(prefix='/api')
STOPWORDS={'자료','자료입니다','문서','문서입니다','내용','내용입니다','비개인','합성','시연','테스트','검증','대한','위한','있습니다','합니다','그리고','the','and','this','that','with'}


def features(text):
    text=re.sub(r'[가-힣a-z]*검증[가-힣a-z]*\d+|\b\d{6,}\b',' ',text.casefold())
    words=[w for w in re.findall(r'[가-힣a-z0-9]{2,}',text) if w not in STOPWORDS]
    result=Counter(words)
    for word in words:
        for i in range(len(word)-2):result['~'+word[i:i+3]]+=.3
    return result


@router.get('/documents/{ident}/related')
def related(request:Request,ident:str):
    doc=find(request.app,ident)
    with connect(request.app) as db:
        rows=[dict(r) for r in db.execute("SELECT id,filename,type,created,stored_name,source,source_path,category,tags,status,error,sha256,substr(content,1,4000) AS content,substr(note,1,1000) AS note FROM documents WHERE status='ready' ORDER BY created DESC LIMIT 1000")]
    # Explicitly bounded; caller is told the scope instead of pretending all were ranked.
    if not any(d['id']==ident for d in rows):rows.append(doc)
    vectors=[features(d['content'][:4000]+' '+d['note'][:1000]) for d in rows]
    counts=Counter(k for vector in vectors for k in vector)
    weighted=[{k:v*(math.log((len(rows)+1)/(counts[k]+1))+1) for k,v in vec.items()} for vec in vectors]
    norms=[math.sqrt(sum(v*v for v in vec.values())) or 1 for vec in weighted]
    index=next(i for i,d in enumerate(rows) if d['id']==ident)
    base=weighted[index]
    output=[]
    for i,candidate in enumerate(rows):
        if candidate['id']==ident:continue
        cosine=sum(v*weighted[i].get(k,0) for k,v in base.items())/(norms[index]*norms[i])
        reasons=[]
        score=0
        common=(set(json.loads(doc['tags']))&set(json.loads(candidate['tags'])))-STOPWORDS
        if common:reasons.append('같은 태그: '+', '.join(sorted(common)));score+=.25
        if doc['source']=='linked' and candidate['source']=='linked' and Path(doc['source_path']).parent==Path(candidate['source_path']).parent:
            reasons.append('같은 폴더: '+str(Path(doc['source_path']).parent));score+=.15
        if candidate['filename'].casefold() in (doc['content']+' '+doc['note']).casefold() or doc['filename'].casefold() in (candidate['content']+' '+candidate['note']).casefold():
            reasons.append('본문 또는 메모에서 파일명을 명시적으로 참조');score+=.4
        overlap=sorted((k for k in set(vectors[index])&set(vectors[i]) if not k.startswith('~')),key=lambda k:base.get(k,0),reverse=True)[:4]
        if cosine>=.22 and len(overlap)>=2:
            reasons.append(f'본문 문자열 유사도 {cosine:.2f} · 공통 표현: '+', '.join(overlap));score+=cosine*.6
        if reasons:
            # A shared category only adds context to independently evidenced links.
            if doc['category'] and doc['category']!='미분류' and doc['category']==candidate['category']:
                reasons.append('같은 카테고리 (보조 근거): '+doc['category']);score+=.03
            output.append({**public(candidate),'excerpt':candidate['content'][:250],'reasons':reasons,'score':round(score,3)})
    output.sort(key=lambda d:d['score'],reverse=True)
    for d in output:d.pop('content',None)
    return {'items':output[:10],'evaluated':len(rows)-1,'limit':1000,'method':'본문 앞 4,000자·메모 앞 1,000자의 로컬 TF-IDF 문자열·메타데이터 근거 / 의미 임베딩 아님'}
