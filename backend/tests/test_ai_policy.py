import json
from fastapi.testclient import TestClient
from backend.app import create_app
from backend import rag
from backend.tests.policy_helpers import approve


def test_one_time_permission_auto_rag_restart_revoke_and_provider(tmp_path, monkeypatch):
    monkeypatch.setenv('GROQ_API_KEY', 'isolated-test')
    monkeypatch.setenv('SEMESTERCLEAN_MODEL_DIR', str(tmp_path / 'missing-model'))
    calls=[]
    def generate(cfg,key,question,sources):
        calls.append(sources)
        return json.dumps({'answer':'MQTT는 발행과 구독으로 메시지를 전달합니다.', 'citations':[{'id':sources[0]['id'],'quote':sources[0]['text']}]})
    monkeypatch.setattr(rag,'generate',generate)
    root=tmp_path/'data'
    with TestClient(create_app(root)) as c:
        c.put('/api/ai/config',json={'provider':'groq','model':'test'})
        assert not c.get('/api/ai/transmission').json()['enabled']
        for name,content in [('IoT_SW_13주차.txt','IoT SW 13주차 수업. MQTT는 발행과 구독으로 메시지를 전달한다. QoS는 메시지 전달 품질 수준이다.'),('IoT_SW_12주차.txt','IoT SW 12주차 수업. 센서와 액추에이터를 연결한다.')]:
            c.post('/api/documents',files={'file':(name,content.encode())})
        q={'question':'13주차 자료의 주요 내용을 요약해줘'}
        assert c.post('/api/rag/ask',json=q).status_code==403 and not calls
        assert c.get('/api/search',params={'q':'MQTT'}).json()['total']==1
        assert c.put('/api/ai/transmission',json={'enabled':True,'acknowledged_version':0}).status_code==409
        approved=approve(c)
        result=c.post('/api/rag/ask',json=q)
        assert result.status_code==200 and result.json()['status']=='answered'
        assert len(calls)==1 and all('13주차' in s['filename'] for s in calls[0])
        assert set(calls[0][0])=={'id','filename','text'}
        assert c.post('/api/rag/ask',json={'question':'IoT SW 13주차 내용을 요약해줘'}).json()['status']=='answered'
        assert c.post('/api/rag/ask',json={'question':'99주차 자료의 주요 내용을 요약해줘'}).json()['status']=='insufficient_evidence'
        assert len(calls)==2
    with TestClient(create_app(root)) as c:
        assert c.get('/api/ai/transmission').json()['revision']==approved['revision']
        c.put('/api/ai/transmission',json={'enabled':False})
        assert c.post('/api/rag/ask',json=q).status_code==403 and len(calls)==2
        approve(c)
        c.put('/api/ai/config',json={'provider':'openai','model':'other'})
        assert not c.get('/api/ai/transmission').json()['enabled']


def test_revocation_during_real_pipeline_discards_response(tmp_path,monkeypatch):
    monkeypatch.setenv('GROQ_API_KEY','isolated-test')
    monkeypatch.setenv('SEMESTERCLEAN_MODEL_DIR',str(tmp_path/'missing'))
    with TestClient(create_app(tmp_path/'data')) as c:
        c.put('/api/ai/config',json={'provider':'groq','model':'test'})
        c.post('/api/documents',files={'file':('13주차.txt','13주차 MQTT 메시지 전달과 QoS를 학습한다.'.encode())})
        approve(c)
        def changed(*args):
            c.put('/api/ai/transmission',json={'enabled':False})
            return json.dumps({'answer':'내용','citations':[{'id':args[-1][0]['id'],'quote':args[-1][0]['text']}]})
        monkeypatch.setattr(rag,'generate',changed)
        response=c.post('/api/rag/ask',json={'question':'13주차 요약해줘'})
        assert response.status_code==403 and 'answer' not in response.json()

