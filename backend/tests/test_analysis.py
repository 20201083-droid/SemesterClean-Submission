from backend.tests.policy_helpers import approve
import json
from fastapi.testclient import TestClient
from backend.app import create_app
from backend import analysis


def test_ai_consent_configuration_and_local_relationships(tmp_path,monkeypatch):
    monkeypatch.delenv('GROQ_API_KEY',raising=False)
    calls=[]
    def completion(*args,**kwargs):
        calls.append(args)
        return json.dumps({'summary':'접근 통제와 보안을 다룹니다.','category':'학교','tags':['보안','보안','#접근통제']})
    monkeypatch.setattr(analysis,'request_completion',completion)
    with TestClient(create_app(tmp_path/'data')) as c:
        docs=[]
        for name,body in [('a.txt','데이터베이스 보안 접근 통제 권한 관리 최소 권한'),('b.md','데이터베이스 보안 접근 통제 권한 관리 실습'),('c.txt','바나나 케이크 오븐 재료 요리 설탕 버터')]:
            docs.append(c.post('/api/documents',files={'file':(name,body.encode())}).json()['document'])
        ident=docs[0]['id']
        assert c.post(f'/api/documents/{ident}/analyze',json={'consent':False}).status_code==403
        approve(c)
        assert c.post(f'/api/documents/{ident}/analyze',json={'consent':True}).status_code==412
        assert not calls
        monkeypatch.setenv('GROQ_API_KEY','test-only-not-a-real-secret')
        c.put('/api/ai/config',json={'provider':'groq','model':'test-model'})
        assert c.post(f'/api/documents/{ident}/analyze',json={'consent':True}).json()['ai_status']=='ready'
        assert len(calls)==1 and '접근 통제' in calls[0][-1]
        related=c.get(f'/api/documents/{ident}/related').json()['items']
        assert related[0]['id']==docs[1]['id']
        assert any('본문 문자열' in reason for reason in related[0]['reasons'])
        assert all(d['id']!=docs[2]['id'] for d in related)
        c.delete('/api/documents/'+docs[1]['id']+'?confirm=true')
        assert c.get(f'/api/documents/{ident}/related').json()['items']==[]
        monkeypatch.setattr(analysis,'request_completion',lambda *a,**kw:'invalid json')
        assert c.post(f'/api/documents/{ident}/analyze',json={'consent':True}).status_code==502
        assert c.get('/api/documents',params={'q':'권한'}).json()['total']==1
