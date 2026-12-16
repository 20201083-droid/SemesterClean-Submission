import json
import threading
import time
import pytest
from fastapi.testclient import TestClient
from backend.app import create_app, connect
from backend import analysis, automatic
from backend.tests.policy_helpers import approve


def wait_for(check):
    for _ in range(120):
        if check(): return
        time.sleep(.1)
    raise AssertionError('Automatic processing did not reach the expected state')


def upload(c, text='학교 과제 공개 문서', name='public.txt'):
    r=c.post('/api/documents',files={'file':(name,text.encode())})
    assert r.status_code==200
    return r.json()['document']


def enable(c, existing=False):
    p=c.get('/api/ai/automatic').json()
    return c.put('/api/ai/automatic',json={'enabled':True,'provider':p['provider'],'model':p['model'],'acknowledged_version':p['version'],'include_existing':existing})


@pytest.fixture
def setup(tmp_path,monkeypatch):
    monkeypatch.setenv('GROQ_API_KEY','test-only')
    monkeypatch.setenv('SEMESTERCLEAN_MODEL_DIR',str(tmp_path/'missing'))
    monkeypatch.setenv('SEMESTERCLEAN_SCAN_INTERVAL','.1')
    calls=[]
    def result(provider,model,key,filename,text,**kwargs):
        calls.append((filename,text))
        return json.dumps({'summary':'공개 문서 요약 '+text[-20:],'category':'학교','tags':['공개']})
    monkeypatch.setattr(analysis,'request_completion',result)
    app=create_app(tmp_path/'data')
    with TestClient(app) as c:
        c.put('/api/ai/config',json={'provider':'groq','model':'test-model'})
        yield c,calls,tmp_path


def test_off_by_default_and_explicit_scope_required(setup):
    c,calls,_=setup
    upload(c)
    assert not c.get('/api/ai/automatic').json()['enabled']
    assert enable(c).status_code==403
    approve(c)
    assert c.put('/api/ai/automatic',json={'enabled':True}).status_code==409
    assert not automatic.once(c.app) and not calls


def test_new_only_and_explicit_existing_selection(setup):
    c,calls,_=setup
    old=upload(c,'기존 공개 자료')
    approve(c);assert enable(c).status_code==200
    assert c.get('/api/documents/'+old['id']).json()['ai_status']=='not_requested'
    new=upload(c,'새 학교 과제 문서','new.txt')
    wait_for(lambda:c.get('/api/documents/'+new['id']).json()['ai_status']=='ready')
    assert len(calls)==1
    assert c.get('/api/documents/'+new['id']).json()['category']=='학교'
    assert c.get('/api/documents/'+old['id']).json()['ai_status']=='not_requested'
    assert enable(c,existing=True).status_code==200
    wait_for(lambda:c.get('/api/documents/'+old['id']).json()['ai_status']=='ready')
    assert len(calls)==2


def test_real_folder_changes_and_manual_category_preserved(setup):
    c,calls,root=setup
    watched=root/'watched';watched.mkdir()
    c.post('/api/folders',json={'path':str(watched)})
    approve(c);enable(c)
    file=watched/'lesson.txt';file.write_text('학교 과제 처음 본문',encoding='utf-8')
    wait_for(lambda:len(c.get('/api/documents').json()['items'])==1)
    doc=c.get('/api/documents').json()['items'][0]
    wait_for(lambda:c.get('/api/documents/'+doc['id']).json()['ai_status']=='ready')
    category=c.post('/api/categories',json={'name':'직접 연구'}).json()
    c.patch('/api/documents/'+doc['id']+'/category',json={'category_id':category['id']})
    file.write_text('학교 과제 내용 수정과 자동 재분석',encoding='utf-8')
    wait_for(lambda:len(calls)==2 and c.get('/api/documents/'+doc['id']).json()['ai_status']=='ready')
    latest=c.get('/api/documents/'+doc['id']).json()
    assert latest['category']=='직접 연구' and latest['ai_category']=='학교'
    assert file.read_text(encoding='utf-8')=='학교 과제 내용 수정과 자동 재분석'


def test_disable_during_call_discards_result(setup,monkeypatch):
    c,calls,_=setup
    entered=threading.Event();release=threading.Event()
    def blocked(*args,**kwargs):
        calls.append(1);entered.set();release.wait(5)
        return json.dumps({'summary':'적용하면 안 됨','category':'학교','tags':[]})
    monkeypatch.setattr(analysis,'request_completion',blocked)
    approve(c);enable(c)
    doc=upload(c)
    assert entered.wait(5)
    try:
        assert c.put('/api/ai/automatic',json={'enabled':False}).status_code==200
    finally:release.set()
    wait_for(lambda:c.get('/api/documents/'+doc['id']).json()['ai_status']!='running')
    latest=c.get('/api/documents/'+doc['id']).json()
    assert latest['summary']=='' and latest['ai_status']=='interrupted'


def test_permission_and_model_change_pause_processing(setup):
    c,calls,_=setup
    approve(c);enable(c)
    c.put('/api/ai/transmission',json={'enabled':False})
    doc=upload(c)
    wait_for(lambda:c.get('/api/documents/'+doc['id']).json()['ai_status']=='not_requested')
    assert not calls and not c.get('/api/ai/automatic').json()['active']
    approve(c)
    assert not c.get('/api/ai/automatic').json()['active']
    enable(c)
    c.put('/api/ai/config',json={'provider':'groq','model':'another-model'})
    upload(c,'모델 변경 후 공개 문서','other.txt')
    time.sleep(1.2)
    assert not calls and not c.get('/api/ai/automatic').json()['active']


def test_failure_not_retried_forever_and_manual_retry(setup,monkeypatch):
    c,calls,_=setup
    def fail(*args,**kwargs):calls.append(1);raise TimeoutError('test failure')
    monkeypatch.setattr(analysis,'request_completion',fail)
    approve(c);enable(c);doc=upload(c)
    wait_for(lambda:c.get('/api/documents/'+doc['id']).json()['ai_status']=='failed')
    time.sleep(1.2)
    assert len(calls)==1 and c.get('/api/ai/automatic').json()['counts']['failed']==1
    monkeypatch.setattr(analysis,'request_completion',lambda *a,**k:json.dumps({'summary':'재시도 완료','category':'학교','tags':[]}))
    assert c.post('/api/documents/'+doc['id']+'/analyze',json={}).status_code==200
    assert c.get('/api/ai/automatic').json()['counts'].get('failed',0)==0


def test_queue_persists_and_ready_result_not_sent_again(tmp_path,monkeypatch):
    monkeypatch.setenv('GROQ_API_KEY','test-only')
    monkeypatch.setenv('SEMESTERCLEAN_MODEL_DIR',str(tmp_path/'missing'))
    actual_monitor=automatic.monitor
    monkeypatch.setattr(automatic,'monitor',lambda app,stop:stop.wait())
    root=tmp_path/'data';calls=[]
    monkeypatch.setattr(analysis,'request_completion',lambda *a,**k:(calls.append(1) or json.dumps({'summary':'완료','category':'학교','tags':[]})))
    with TestClient(create_app(root)) as c:
        c.put('/api/ai/config',json={'provider':'groq','model':'test'})
        approve(c);enable(c);doc=upload(c)
        assert c.get('/api/documents/'+doc['id']).json()['ai_status']=='queued'
    monkeypatch.setattr(automatic,'monitor',actual_monitor)
    with TestClient(create_app(root)) as c:
        wait_for(lambda:c.get('/api/documents/'+doc['id']).json()['ai_status']=='ready')
        assert len(calls)==1
    with TestClient(create_app(root)) as c:
        assert c.get('/api/ai/automatic').json()['active']
        assert not automatic.once(c.app) and len(calls)==1
    assert list((root/'backups').glob('before-automatic-analysis-*.sqlite3'))
