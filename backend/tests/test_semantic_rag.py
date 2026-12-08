import json
import time
from fastapi.testclient import TestClient
from backend.app import create_app,connect
from backend.semantic import Encoder,MODEL_KEY
from backend import rag


def wait_index(client,n):
    for _ in range(200):
        if client.get('/api/semantic/status').json()['indexed']==n:return
        time.sleep(.1)
    raise AssertionError(client.get('/api/semantic/status').json())


def test_real_model_search_incremental_and_restart(tmp_path):
    root=tmp_path/'data';question='DB 접근 권한을 과하게 줬을 때 위험성'
    with TestClient(create_app(root)) as c:
        docs=[]
        for name,text in [('one.txt','사용자에게 필요 이상의 데이터베이스 권한을 부여하면 보안 위험이 증가한다. 최소 권한 원칙을 적용해야 한다.'),('two.md','케이크에는 설탕과 버터를 넣어 오븐에서 굽는다.'),('three.txt','도서관 이용 시간은 오전 아홉 시부터 저녁 여섯 시까지다.')]:
            docs.append(c.post('/api/documents',files={'file':(name,text.encode())}).json()['document'])
        wait_index(c,3)
        keyword=c.get('/api/search',params={'q':question,'mode':'keyword'}).json()
        result=c.get('/api/search',params={'q':question}).json()
        assert keyword['total']==0
        assert result['items'][0]['id']==docs[0]['id']
        assert result['items'][0]['semantic_score']>.84
        assert all(d['id']!=docs[1]['id'] for d in result['items'])
        with connect(c.app) as db:
            db.execute("UPDATE documents SET content='문서 내용이 완전히 수정되었습니다. 수영 연습은 매주 토요일입니다.' WHERE id=?",(docs[0]['id'],))
        wait_index(c,3)
        c.delete('/api/documents/'+docs[1]['id']+'?confirm=true')
        wait_index(c,2)
        assert all(d['id']!=docs[1]['id'] for d in c.get('/api/search',params={'q':'케이크'}).json()['items'])
    with TestClient(create_app(root)) as c:
        wait_index(c,2)
        assert c.get('/api/search',params={'q':'수영 연습'}).json()['items'][0]['id']==docs[0]['id']
        with connect(c.app) as db:assert db.execute('SELECT DISTINCT model_key FROM semantic_chunks').fetchone()[0]==MODEL_KEY


def test_rag_consent_references_and_missing_key(tmp_path,monkeypatch):
    monkeypatch.delenv('GROQ_API_KEY',raising=False)
    calls=[]
    def response(cfg,key,question,sources):
        calls.append(sources)
        return json.dumps({'answer':'과도한 권한은 보안 위험을 높입니다.','citations':[{'id':sources[0]['id'],'quote':sources[0]['text']}]})
    monkeypatch.setattr(rag,'generate',response)
    with TestClient(create_app(tmp_path/'data')) as c:
        d=c.post('/api/documents',files={'file':('doc.txt','데이터베이스에 필요 이상의 권한을 부여하면 보안 위험이 증가합니다.'.encode())}).json()['document']
        wait_index(c,1)
        q={'question':'DB 접근 권한을 과하게 줬을 때 위험성'}
        prepared=c.post('/api/rag/prepare',json=q).json()
        assert prepared['sources'][0]['id']==d['id'] and not calls
        body={**q,'evidence_token':prepared['evidence_token'],'consent_doc_ids':[]}
        assert c.post('/api/rag/answer',json=body).status_code==403
        body['consent_doc_ids']=[d['id']]
        assert c.post('/api/rag/answer',json=body).status_code==412
        monkeypatch.setenv('GROQ_API_KEY','test-only')
        c.put('/api/ai/config',json={'provider':'groq','model':'test-model'})
        body['evidence_token']=c.post('/api/rag/prepare',json=q).json()['evidence_token']
        result=c.post('/api/rag/answer',json=body).json()
        assert result['status']=='answered' and result['citations'][0]['id']==d['id']
        assert set(calls[0][0])=={'id','filename','text'}
        monkeypatch.setattr(rag,'generate',lambda *args:json.dumps({'answer':'가짜','citations':[{'id':'nonexistent','quote':'가짜 근거'}]}))
        assert c.post('/api/rag/answer',json=body).status_code==502
        c.delete('/api/documents/'+d['id']+'?confirm=true')
        assert c.post('/api/rag/answer',json=body).status_code==409
        assert c.post('/api/rag/prepare',json=q).json()['status']=='insufficient_evidence'


def test_missing_model_keyword_fallback(tmp_path,monkeypatch):
    monkeypatch.setenv('SEMESTERCLEAN_MODEL_DIR',str(tmp_path/'missing'))
    with TestClient(create_app(tmp_path/'data')) as c:
        c.post('/api/documents',files={'file':('doc.txt','키워드대체검증문장'.encode())})
        r=c.get('/api/search',params={'q':'키워드대체검증'}).json()
        assert r['total']==1 and r['mode']=='keyword' and r['warning']
