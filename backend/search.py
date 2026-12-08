"""Hybrid retrieval followed by local query/passage relevance checking."""
import re
import time
from fastapi import APIRouter, Query, Request
from .app import connect
from .documents import listing, public

router = APIRouter(prefix='/api')
RERANK_LIMIT = 40
# Bare filler has no subject; short topical words remain valid queries.
FILLER = {'이거', '그거', '저거', '자료', '문서', '파일', '내용', '찾아줘', '찾아주세요', '검색', '보여줘', '좀', '해줘'}


def metadata_matches(request, q, kind, category):
    with connect(request.app) as db:
        rows = db.execute("""SELECT id,filename,type,created,status,error,sha256,stored_name,
            source,source_path,source_url,category,category_id,category_source,tags,ai_status,
            substr(content,1,250) AS excerpt FROM documents WHERE status='ready'
            AND (?='' OR type=?) AND (?='' OR COALESCE(NULLIF(category,''),'미분류')=?)
            AND (lower(type)=lower(?) OR (source='url' AND instr(lower(source_url),lower(?))>0))
            ORDER BY created DESC LIMIT 100""", (kind, kind, category, category, q.strip(), q.strip())).fetchall()
    items = []
    for row in rows:
        doc = dict(row)
        reason = '파일 형식 일치' if doc['type'].casefold() == q.strip().casefold() else '저장한 웹주소 일치'
        items.append((public(doc), reason))
    return items


def hybrid(request, q, kind='', category='', limit=24, offset=0, mode='hybrid', sort='relevance'):
    started = time.perf_counter()
    kind = kind.upper()
    keyword = listing(request, q=q, kind=kind, category=category, sort='relevance', limit=100, offset=0)
    results = {d['id']: {**d, 'fusion_score': 1/(60+rank), 'reasons': ['파일명·본문·메모 키워드 일치'], 'keyword_rank': rank+1}
               for rank, d in enumerate(keyword['items'])}
    for doc, reason in metadata_matches(request, q, kind, category):
        old = results.get(doc['id'])
        if old:
            old['reasons'].append(reason)
        else:
            results[doc['id']] = {**doc, 'fusion_score': 1/60, 'reasons': [reason], 'keyword_rank': 1}
    direct_count = len(results)
    warning = ''
    semantic = []
    check = {'state': 'keyword', 'evaluated': 0, 'excluded': 0, 'limit': RERANK_LIMIT}
    tokens = re.findall(r'[\w]+', q.casefold())
    topical = [t for t in tokens if t not in FILLER]
    if mode != 'keyword' and q.strip() and topical:
        try:
            semantic = request.app.state.semantic.search(q, kind, category)
        except Exception:
            warning = '의미 모델 미설치·실행 오류로 키워드 검색만 사용합니다.'
        threshold = max(.78, semantic[0]['semantic_score']-.08 if semantic else .78)
        for rank, doc in enumerate(d for d in semantic[:100] if d['semantic_score'] >= threshold):
            old = results.get(doc['id'], {})
            results[doc['id']] = {**doc, 'fusion_score': old.get('fusion_score', 0) + 1/(60+rank),
                                  'reasons': old.get('reasons', []), 'keyword_rank': old.get('keyword_rank')}
        if semantic and results:
            candidates = sorted(results.values(), key=lambda d: d['fusion_score'], reverse=True)[:RERANK_LIMIT]
            try:
                scores = request.app.state.reranker.score(q, candidates)
                best = max(scores, default=-100)
                # Logits are model scores, not correctness probabilities. A compact
                # topic needs stronger evidence, but semantics are never disabled by length.
                compact = len(topical) == 1 and len(topical[0]) <= 16
                relative_floor = best - (3.0 if compact else 6.0)
                checked = set()
                for doc, score in zip(candidates, scores):
                    checked.add(doc['id'])
                    doc['relevance_score'] = round(score, 4)
                    if not doc.get('keyword_rank'):
                        # Require independent signals. Korean paraphrases can be
                        # underscored by this multilingual reranker; a strong E5
                        # match may compensate, but cannot rescue a clear rejection.
                        cosine = doc['semantic_score']
                        supported = (score >= -3.0 or (cosine >= .82 and score >= -4.0)) if compact else (score >= -3.0 or (cosine >= .87 and score >= -6.5))
                        if not supported or score < relative_floor:
                            results.pop(doc['id'], None)
                            continue
                        doc['reasons'] = ['의미 관련성 재검사 통과']
                # Unchecked semantic candidates must not sneak into subsequent pages.
                results = {i: d for i, d in results.items() if d.get('keyword_rank') or i in checked}
                check.update(state='checked', evaluated=len(candidates), model=request.app.state.reranker.status()['model'])
            except Exception:
                results = {i: d for i, d in results.items() if d.get('keyword_rank')}
                warning = '관련성 재검사 모델을 사용할 수 없어 정확히 일치하는 자료만 표시합니다. 로컬 검색 설정을 확인하세요.'
                check['state'] = 'unavailable'
    elif not topical and q.strip():
        check['state'] = 'needs_detail'
    check['excluded'] = max(0, len(semantic) - sum(1 for d in results.values() if 'semantic_score' in d))
    ordered = sorted(results.values(), key=lambda d: (bool(d.get('keyword_rank')), d.get('relevance_score', -100), d['fusion_score']), reverse=True)
    if sort == 'name':
        ordered.sort(key=lambda d: d['filename'].casefold())
    elif sort in ('new', 'old'):
        ordered.sort(key=lambda d: d['created'], reverse=sort == 'new')
    notice = ''
    if not ordered and check['state'] != 'unavailable':
        notice = '관련성이 높은 자료를 찾지 못했습니다. 기억나는 주제·문서명·상황을 조금 더 입력해 보세요.'
    return {'items': ordered[offset:offset+limit], 'total': len(ordered), 'keyword_total': keyword['total'],
            'direct_total': direct_count, 'candidate_limit': 100, 'relevance_check': check, 'notice': notice,
            'index': request.app.state.semantic.status(), 'warning': warning,
            'mode': 'keyword' if mode == 'keyword' or warning else 'hybrid', 'elapsed_ms': round((time.perf_counter()-started)*1000, 1)}


@router.get('/search')
def search(request: Request, q: str = Query('', max_length=1000), kind: str = '', category: str = '', limit: int = Query(24, ge=1, le=100), offset: int = Query(0, ge=0), mode: str = 'hybrid', sort: str = 'relevance'):
    if not q.strip():
        return listing(request, q='', kind=kind, category=category, sort=sort, limit=limit, offset=offset)
    return hybrid(request, q, kind, category, limit, offset, mode, sort)
