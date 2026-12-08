import time
from fastapi import APIRouter, Query, Request
from .documents import listing
router=APIRouter(prefix='/api')


def hybrid(request,q,kind='',category='',limit=24,offset=0,mode='hybrid',sort='relevance'):
    started=time.perf_counter()
    keyword=listing(request,q=q,kind=kind,category=category,sort='relevance',limit=100,offset=0)
    results={d['id']:{**d,'fusion_score':1/(60+rank),'reasons':['FTS5 본문·파일명 키워드 일치'],'keyword_rank':rank+1} for rank,d in enumerate(keyword['items'])}
    error='';semantic=[]
    if mode!='keyword' and q.strip():
        try:semantic=request.app.state.semantic.search(q,kind,category)
        except Exception:error='의미 모델 미설치·실행 오류로 키워드 검색만 사용합니다.'
    threshold=max(.78,(semantic[0]['semantic_score']-.08) if semantic else .78)
    semantic=[d for d in semantic if d['semantic_score']>=threshold]
    for rank,d in enumerate(semantic[:100]):
        old=results.get(d['id'],{})
        d.update(fusion_score=old.get('fusion_score',0)+1/(60+rank),reasons=old.get('reasons',[])+[f"의미 코사인 유사도 {d['semantic_score']:.3f}"],keyword_rank=old.get('keyword_rank'))
        results[d['id']]=d
    ordered=sorted(results.values(),key=lambda d:d['fusion_score'],reverse=True)
    if sort=='name':ordered.sort(key=lambda d:d['filename'].casefold())
    elif sort in ('new','old'):ordered.sort(key=lambda d:d['created'],reverse=sort=='new')
    return {'items':ordered[offset:offset+limit],'total':len(ordered),'keyword_total':keyword['total'],'candidate_limit':100,'index':request.app.state.semantic.status(),'warning':error,'mode':'keyword' if mode=='keyword' or error else 'hybrid','elapsed_ms':round((time.perf_counter()-started)*1000,1)}


@router.get('/search')
def search(request:Request,q:str=Query('',max_length=1000),kind:str='',category:str='',limit:int=Query(24,ge=1,le=100),offset:int=Query(0,ge=0),mode:str='hybrid',sort:str='relevance'):
    if not q.strip():return listing(request,q='',kind=kind,category=category,sort=sort,limit=limit,offset=offset)
    return hybrid(request,q,kind,category,limit,offset,mode,sort)
