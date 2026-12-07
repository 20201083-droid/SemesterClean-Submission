import time
import sqlite3
from fastapi.testclient import TestClient
from backend.app import create_app


def eventually(check):
    for _ in range(100):
        if check(): return
        time.sleep(.05)
    raise AssertionError('자동 갱신 시간 초과')


def test_remove_and_folder_lifecycle(tmp_path,monkeypatch):
    monkeypatch.setenv('SEMESTERCLEAN_SCAN_INTERVAL','.1')
    folder=tmp_path/'watched';folder.mkdir()
    root=tmp_path/'data'
    with TestClient(create_app(root)) as c:
        d=c.post('/api/documents',files={'file':('upload.txt','삭제검증내용'.encode())}).json()['document']
        assert c.delete('/api/documents/'+d['id']).status_code==400
        assert c.delete('/api/documents/'+d['id']+'?confirm=true').status_code==200
        assert not (root/'originals'/d['stored_name']).exists()
        assert c.get('/api/documents',params={'q':'삭제검증내용'}).json()['total']==0
        f=c.post('/api/folders',json={'path':str(folder)}).json()
        file=folder/'lesson.txt';file.write_text('접근통제 첫번째 원본문장',encoding='utf-8')
        eventually(lambda:c.get('/api/documents',params={'q':'첫번째'}).json()['total']==1)
        doc=c.get('/api/documents').json()['items'][0]
        assert c.get(doc['original_url']).content==file.read_bytes()
        file.write_text('접근통제 두번째 변경문장',encoding='utf-8')
        eventually(lambda:c.get('/api/documents',params={'q':'두번째'}).json()['total']==1)
        renamed=folder/'renamed.txt';file.rename(renamed)
        eventually(lambda:c.get('/api/documents').json()['items'][0]['filename']=='renamed.txt')
        assert renamed.read_text(encoding='utf-8')=='접근통제 두번째 변경문장'
        assert c.delete('/api/documents/'+doc['id']+'?confirm=true').status_code==200
        time.sleep(.4)
        assert c.get('/api/documents').json()['total']==0
        assert renamed.exists()
    with TestClient(create_app(root)) as c:
        time.sleep(.4)
        assert c.get('/api/documents').json()['total']==0
        assert c.get('/api/folders').json()[0]['id']==f['id']
        new=folder/'new.md';new.write_text('삭제전용문장',encoding='utf-8')
        eventually(lambda:c.get('/api/documents',params={'q':'삭제전용문장'}).json()['total']==1)
        ident=c.get('/api/documents').json()['items'][0]['id']
        new.unlink() # Test-created input only; service never performs this deletion.
        eventually(lambda:c.get('/api/documents/'+ident).json()['status']=='missing')
        assert c.get('/api/documents/'+ident+'/original').status_code==404
        assert c.delete('/api/folders/'+f['id']).status_code==200
        assert renamed.exists()
        assert c.get('/api/documents').json()['total']==0
    with sqlite3.connect(root/'semesterclean.sqlite3') as db:
        assert db.execute('SELECT count(*) FROM exclusions').fetchone()[0]==1
