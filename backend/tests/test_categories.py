from backend.tests.policy_helpers import approve
import json
import sqlite3
from fastapi.testclient import TestClient
from backend.app import create_app, connect
from backend import analysis, folders
from backend.backup import restore


def upload(c, text='최소 권한과 접근 통제 정책', name='public.txt'):
    return c.post('/api/documents', files={'file': (name, text.encode())}).json()['document']


def test_categories_crud_manual_ai_and_restart(tmp_path, monkeypatch):
    monkeypatch.setenv('GROQ_API_KEY', 'test-not-a-real-key')
    root = tmp_path / 'data'
    app = create_app(root)
    with TestClient(app) as c:
        doc = upload(c)
        ident = doc['id']
        cat = c.post('/api/categories', json={'name': '연구 자료'}).json()
        assert c.post('/api/categories', json={'name': ' 연구 자료 '}).status_code == 409
        assert c.post('/api/categories', json={'name': '  '}).status_code == 422
        route = '/api/documents/' + ident + '/category'
        assert c.patch(route, json={'category_id': 'missing'}).status_code == 404
        assert c.patch(route, json={'category_id': cat['id']}).json()['category_source'] == 'manual'
        c.put('/api/ai/config', json={'provider': 'groq', 'model': 'test-model'})
        approve(c)
        calls = []
        def complete(*args, **kwargs):
            calls.append(kwargs['categories'])
            return json.dumps({'summary': '접근 통제 정책입니다.', 'category': '학교', 'tags': ['보안']})
        monkeypatch.setattr(analysis, 'request_completion', complete)
        result = c.post(f'/api/documents/{ident}/analyze', json={'consent': True})
        assert result.status_code == 200
        assert result.json()['category'] == '연구 자료'
        assert result.json()['ai_category'] == '학교'
        assert '연구 자료' in calls[0]
        c.patch('/api/categories/' + cat['id'], json={'name': '보안 연구'})
        assert c.get('/api/search', params={'category': '보안 연구'}).json()['total'] == 1
        assert c.get('/api/categories').json()['items']
        assert c.patch('/api/categories/uncategorized', json={'name': '기타'}).status_code == 409
        c.patch(f'/api/documents/{ident}/note', json={'note': '보존 메모'})
    with TestClient(create_app(root)) as c:
        d = c.get('/api/documents/' + ident).json()
        assert d['category'] == '보안 연구' and d['category_source'] == 'manual'
        assert d['summary'] == '접근 통제 정책입니다.' and d['note'] == '보존 메모'
        assert c.get(d['original_url']).content == doc['content'].encode()
        assert c.request('DELETE', '/api/categories/' + cat['id'], json={}).json()['moved_documents'] == 1
        d = c.get('/api/documents/' + ident).json()
        assert d['category_id'] == 'uncategorized' and d['category_source'] == 'manual'
        assert c.get('/api/search', params={'category': '미분류'}).json()['total'] == 1
        assert c.get(d['original_url']).status_code == 200
        assert c.patch(route, json={'mode': 'ai'}).json()['category'] == '학교'


def test_manual_category_survives_folder_body_change(tmp_path):
    app = create_app(tmp_path / 'data')
    watched = tmp_path / 'watched'; watched.mkdir()
    source = watched / 'linked.txt'; source.write_text('최초 본문', encoding='utf-8')
    with TestClient(app) as c:
        c.post('/api/folders', json={'path': str(watched)})
        folders.scan(app); folders.scan(app)
        d = c.get('/api/documents').json()['items'][0]
        cat = c.post('/api/categories', json={'name': '수동 분류'}).json()
        c.patch('/api/documents/' + d['id'] + '/category', json={'category_id': cat['id']})
        source.write_text('수정된 실제 본문 · 새 검색 문장', encoding='utf-8')
        folders.scan(app); folders.scan(app)
        updated = c.get('/api/documents/' + d['id']).json()
        assert updated['content'].startswith('수정된')
        assert updated['category_id'] == cat['id'] and updated['category_source'] == 'manual'
        assert updated['ai_category_id'] is None
        assert c.get('/api/documents', params={'q': '새 검색'}).json()['total'] == 1


def test_v2_backup_migration_and_restore_preserve_data(tmp_path):
    root = tmp_path / 'data'
    app = create_app(root)
    with TestClient(app) as c:
        d = upload(c)
        c.patch('/api/documents/' + d['id'] + '/note', json={'note': '기존 사용자 메모'})
    # Recreate the precise pre-v3 document schema on an isolated DB.
    with connect(app) as db:
        db.execute('DROP TABLE categories')
        for column in ('category_id', 'category_source', 'ai_category_id', 'ai_category'):
            db.execute('ALTER TABLE documents DROP COLUMN ' + column)
        db.execute("UPDATE documents SET category='학교',summary='기존 AI 요약',tags='[\"접근\"]'")
        db.execute('PRAGMA user_version=2')
        before = tuple(db.execute('SELECT id,content,note,summary,category,tags,sha256 FROM documents').fetchone())
    app2 = create_app(root)
    backups = sorted((root / 'backups').glob('before-categories-v3-*.sqlite3'))
    with sqlite3.connect(backups[-1]) as db:
        assert db.execute('PRAGMA user_version').fetchone()[0] == 2
        assert db.execute('PRAGMA integrity_check').fetchone()[0] == 'ok'
    with TestClient(app2) as c:
        migrated = c.get('/api/documents/' + d['id']).json()
        assert migrated['category_id'] != 'uncategorized'
        assert migrated['ai_category'] == '학교'
    with connect(app2) as db:
        assert tuple(db.execute('SELECT id,content,note,summary,category,tags,sha256 FROM documents').fetchone()) == before
    restore(root, backups[-1])
    with sqlite3.connect(root / 'semesterclean.sqlite3') as db:
        assert db.execute('PRAGMA user_version').fetchone()[0] == 2
        assert tuple(db.execute('SELECT id,content,note,summary,category,tags,sha256 FROM documents').fetchone()) == before
