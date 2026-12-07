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
        excluded_renamed=folder/'excluded-renamed.txt'
        renamed.rename(excluded_renamed)
        renamed=excluded_renamed
        time.sleep(.4)
        assert c.get('/api/documents').json()['total']==0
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


def test_shared_content_across_two_linked_locations(tmp_path,monkeypatch):
    monkeypatch.setenv('SEMESTERCLEAN_SCAN_INTERVAL','.1')
    a=tmp_path/'a';b=tmp_path/'b';a.mkdir();b.mkdir()
    (a/'one.txt').write_text('처음공통문서',encoding='utf-8')
    (b/'two.txt').write_text('처음공통문서',encoding='utf-8')
    with TestClient(create_app(tmp_path/'data')) as c:
        fa=c.post('/api/folders',json={'path':str(a)}).json()
        fb=c.post('/api/folders',json={'path':str(b)}).json()
        eventually(lambda:c.get('/api/documents').json()['total']==1)
        time.sleep(.3)
        old=c.get('/api/documents').json()['items'][0]
        (a/'one.txt').write_text('새롭게변경된원문',encoding='utf-8')
        eventually(lambda:c.get('/api/documents',params={'q':'새롭게변경된원문'}).json()['total']==1)
        assert c.get(old['original_url']).content==(b/'two.txt').read_bytes()
        assert c.get('/api/documents/'+old['id']).json()['source_path']==str(b/'two.txt')
        c.delete('/api/folders/'+fb['id'])
        assert c.get('/api/documents').json()['total']==1
        c.delete('/api/folders/'+fa['id'])
        assert (a/'one.txt').exists() and (b/'two.txt').exists()


def test_existing_mvp_database_is_backed_up_and_preserved(tmp_path):
    import hashlib,uuid
    root=tmp_path/'existing';(root/'originals').mkdir(parents=True)
    ident=str(uuid.uuid4());name=ident+'.txt';raw='기존자료영속검증'.encode()
    (root/'originals'/name).write_bytes(raw)
    with sqlite3.connect(root/'semesterclean.sqlite3') as db:
        db.executescript("CREATE TABLE documents(id TEXT PRIMARY KEY,filename TEXT NOT NULL,type TEXT NOT NULL,created TEXT NOT NULL,stored_name TEXT NOT NULL UNIQUE,content TEXT NOT NULL,status TEXT NOT NULL,error TEXT NOT NULL,sha256 TEXT NOT NULL UNIQUE,note TEXT NOT NULL DEFAULT ''); CREATE VIRTUAL TABLE documents_fts USING fts5(filename,content,note,content='documents',content_rowid='rowid',tokenize='trigram');")
        db.execute('INSERT INTO documents VALUES(?,?,?,?,?,?,?,?,?,?)',(ident,'old.txt','TXT','2026-12-07',name,raw.decode(),'ready','',hashlib.sha256(raw).hexdigest(),'기존메모'))
        db.execute("INSERT INTO documents_fts(documents_fts) VALUES('rebuild')")
    with TestClient(create_app(root)) as c:
        assert c.get('/api/documents/'+ident).json()['note']=='기존메모'
        assert c.get('/api/documents',params={'q':'기존자료영속검증'}).json()['total']==1
        assert c.get('/api/documents/'+ident+'/original').content==raw
    assert (root/'backups'/'before-integration-v2.sqlite3').exists()


def test_uploading_linked_content_keeps_a_real_managed_copy(tmp_path,monkeypatch):
    monkeypatch.setenv('SEMESTERCLEAN_SCAN_INTERVAL','.1')
    root=tmp_path/'data';folder=tmp_path/'folder';folder.mkdir()
    original=folder/'same.txt';original.write_text('연결후업로드사본검증',encoding='utf-8')
    with TestClient(create_app(root)) as c:
        f=c.post('/api/folders',json={'path':str(folder)}).json()
        eventually(lambda:c.get('/api/documents').json()['total']==1)
        d=c.get('/api/documents').json()['items'][0]
        assert d['source']=='linked'
        with original.open('rb') as stream:r=c.post('/api/documents',files={'file':(original.name,stream)}).json()
        assert r['duplicate'] and r['document']['id']==d['id']
        assert r['document']['source']=='upload'
        assert (root/'originals'/d['stored_name']).read_bytes()==original.read_bytes()
        c.delete('/api/folders/'+f['id'])
        assert c.get(d['original_url']).content==original.read_bytes()
        c.delete('/api/documents/'+d['id']+'?confirm=true')
        assert original.exists()
