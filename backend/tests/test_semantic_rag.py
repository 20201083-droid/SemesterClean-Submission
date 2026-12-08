from backend.tests.policy_helpers import approve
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


def test_real_model_search_incremental_and_restart(tmp_path,monkeypatch):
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
    encode=Encoder.encode
    def restored(self,texts,query=False):
        assert query,'재시작 시 이미 색인한 문서를 재임베딩하면 안 됩니다.'
        return encode(self,texts,query)
    monkeypatch.setattr(Encoder,'encode',restored)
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
        approve(c)
        body['consent_doc_ids']=[d['id']]
        assert c.post('/api/rag/answer',json=body).status_code==412
        monkeypatch.setenv('GROQ_API_KEY','test-only')
        c.put('/api/ai/config',json={'provider':'groq','model':'test-model'})
        body['evidence_token']=c.post('/api/rag/prepare',json=q).json()['evidence_token']
        result=c.post('/api/rag/answer',json=body).json()
        assert result['status']=='answered' and result['citations'][0]['id']==d['id']
        assert set(calls[0][0])=={'id','filename','text'}
        monkeypatch.setattr(rag,'generate',lambda *args:(_ for _ in ()).throw(TimeoutError('test API failure')))
        assert c.post('/api/rag/answer',json=body).status_code==502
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


def test_folder_semantic_add_modify_exclude_disconnect(tmp_path,monkeypatch):
    monkeypatch.setenv('SEMESTERCLEAN_SCAN_INTERVAL','.1')
    folder=tmp_path/'watched';folder.mkdir()
    file=folder/'lesson.txt'
    with TestClient(create_app(tmp_path/'data')) as c:
        f=c.post('/api/folders',json={'path':str(folder)}).json()
        file.write_text('데이터베이스 사용자는 업무에 꼭 필요한 최소 권한만 가져야 한다.',encoding='utf-8')
        # The index worker observes documents discovered by the real folder monitor.
        for _ in range(200):
            state=c.get('/api/semantic/status').json()
            if state['total']==state['indexed']==1:break
            time.sleep(.1)
        else:raise AssertionError(state)
        result=c.get('/api/search',params={'q':'DB 접근 권한을 과하게 줬을 때 위험성'}).json()
        ident=result['items'][0]['id']
        file.write_text('수영 강습은 토요일 오전에 시작하며 자유형과 평영을 연습한다.',encoding='utf-8')
        for _ in range(200):
            with connect(c.app) as db:
                parts=db.execute('SELECT text FROM semantic_chunks WHERE doc_id=?',(ident,)).fetchall()
            if parts and '수영' in parts[0][0]:break
            time.sleep(.1)
        else:raise AssertionError('폴더 수정 후 청크가 갱신되지 않았습니다.')
        assert c.get('/api/search',params={'q':'수영 강습'}).json()['items'][0]['id']==ident
        c.delete('/api/documents/'+ident+'?confirm=true')
        time.sleep(.4)
        assert c.get('/api/search',params={'q':'수영 강습'}).json()['total']==0
        assert file.exists()
        c.post('/api/folders/'+f['id']+'/reset-exclusions')
        for _ in range(200):
            state=c.get('/api/semantic/status').json()
            if state['total']==state['indexed']==1:break
            time.sleep(.1)
        else:raise AssertionError(state)
        c.delete('/api/folders/'+f['id'])
        assert c.get('/api/search',params={'q':'수영 강습'}).json()['total']==0
        with connect(c.app) as db:assert db.execute('SELECT count(*) FROM semantic_chunks').fetchone()[0]==0
        assert file.exists()


def test_model_version_invalidation_and_corrupt_vector_fallback(tmp_path):
    with TestClient(create_app(tmp_path/'data')) as c:
        d=c.post('/api/documents',files={'file':('test.txt','벡터차원검증 문서입니다.'.encode())}).json()['document']
        wait_index(c,1)
        with connect(c.app) as db:db.execute("UPDATE semantic_docs SET model_key='old-model-768' WHERE doc_id=?",(d['id'],))
        wait_index(c,1)
        with connect(c.app) as db:
            assert db.execute('SELECT model_key FROM semantic_chunks').fetchone()[0]==MODEL_KEY
            db.execute("UPDATE semantic_chunks SET vector=?",(b'bad vector',))
        r=c.get('/api/search',params={'q':'벡터차원검증'}).json()
        assert r['mode']=='keyword' and r['items'][0]['id']==d['id'] and r['warning']
        assert len(c.get('/api/semantic/status').json()['failures'])==1
        c.post('/api/semantic/retry')
        wait_index(c,1)
        assert c.get('/api/search',params={'q':'벡터차원검증'}).json()['mode']=='hybrid'
