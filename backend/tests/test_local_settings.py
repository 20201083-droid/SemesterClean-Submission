from backend.tests.policy_helpers import approve
import json
import subprocess
import sys
import time

import pytest
from fastapi.testclient import TestClient
from backend import analysis, rag, local_settings
from backend.app import create_app
from backend.local_settings import KEY_FILE, api_key, load_private_keys, save_groq_key

pytestmark = pytest.mark.skipif(sys.platform != 'win32', reason='Windows DPAPI tests')
DUMMY = 'synthetic-test-only-not-a-real-api-key'


def test_encrypted_persistence_across_process_and_environment_priority(tmp_path, monkeypatch):
    monkeypatch.delenv('GROQ_API_KEY', raising=False)
    save_groq_key(tmp_path, DUMMY)
    assert DUMMY.encode() not in (tmp_path / KEY_FILE).read_bytes()
    app = create_app(tmp_path)
    assert api_key(app, 'groq') == DUMMY
    # A new Python process represents closing the terminal and starting again.
    code = "from backend.local_settings import load_private_keys; import sys; k,e=load_private_keys(sys.argv[1]); assert k.get('groq') and not e; print('restored')"
    run = subprocess.run([sys.executable, '-c', code, str(tmp_path)], capture_output=True, text=True, check=True)
    assert run.stdout.strip() == 'restored'
    monkeypatch.setenv('GROQ_API_KEY', 'synthetic-environment-override')
    assert api_key(app, 'groq') == 'synthetic-environment-override'
    monkeypatch.setenv('GROQ_API_KEY', '')
    assert api_key(app, 'groq') == ''
    monkeypatch.delenv('GROQ_API_KEY')
    save_groq_key(tmp_path, 'synthetic-replacement')
    assert api_key(app, 'groq') == DUMMY  # Reload only on backend startup.
    assert api_key(create_app(tmp_path), 'groq') == 'synthetic-replacement'


def test_corrupt_or_missing_key_keeps_local_management_working(tmp_path, monkeypatch):
    monkeypatch.delenv('GROQ_API_KEY', raising=False)
    assert load_private_keys(tmp_path) == ({}, '')
    path = tmp_path / KEY_FILE
    path.parent.mkdir()
    path.write_bytes(b'invalid-encrypted-test-data')
    with TestClient(create_app(tmp_path)) as c:
        cfg = c.get('/api/ai/config').json()
        assert not cfg['configured'] and cfg['local_key_error']
        assert 'invalid-encrypted-test-data' not in json.dumps(cfg)
        doc = c.post('/api/documents', files={'file': ('sample.txt', '로컬설정검색검증'.encode())}).json()['document']
        assert c.get('/api/documents', params={'q': '로컬설정검색검증'}).json()['total'] == 1
        assert c.get(doc['original_url']).content == '로컬설정검색검증'.encode()
        approve(c)
        assert c.post('/api/documents/'+doc['id']+'/analyze', json={'consent': True}).status_code == 412


def test_hidden_cli_and_invalid_input_do_not_disclose_or_replace_key(tmp_path, monkeypatch, capsys):
    monkeypatch.setenv('SEMESTERCLEAN_DATA_DIR', str(tmp_path))
    monkeypatch.setattr(sys, 'argv', ['local_settings', '--set-groq'])
    monkeypatch.setattr(local_settings.getpass, 'getpass', lambda *a: DUMMY)
    assert local_settings.main() == 0
    assert DUMMY not in capsys.readouterr().out
    before = (tmp_path / KEY_FILE).read_bytes()
    monkeypatch.setattr(local_settings.getpass, 'getpass', lambda *a: '')
    assert local_settings.main() == 1
    assert (tmp_path / KEY_FILE).read_bytes() == before
    def unavailable(*args):
        raise local_settings.getpass.GetPassWarning('test')
    monkeypatch.setattr(local_settings.getpass, 'getpass', unavailable)
    assert local_settings.main() == 1
    assert (tmp_path / KEY_FILE).read_bytes() == before
    monkeypatch.setattr(sys, 'argv', ['local_settings', '--status'])
    assert local_settings.main() == 0
    assert DUMMY not in capsys.readouterr().out


def test_saved_key_analysis_and_rag_require_separate_consent(tmp_path, monkeypatch, caplog, capsys):
    monkeypatch.delenv('GROQ_API_KEY', raising=False)
    save_groq_key(tmp_path, DUMMY)
    calls = []
    def completion(provider, model, key, filename, content, **kwargs):
        assert key == DUMMY
        calls.append('analysis')
        return json.dumps({'summary': '최소 권한이 필요합니다.', 'category': '학교', 'tags': ['보안']})
    def answer(cfg, key, question, sources):
        assert key == DUMMY
        calls.append('rag')
        return json.dumps({'answer': '과도한 권한은 보안 위험을 높입니다.', 'citations': [{'id': sources[0]['id'], 'quote': sources[0]['text']}]})
    monkeypatch.setattr(analysis, 'request_completion', completion)
    monkeypatch.setattr(rag, 'generate', answer)
    with TestClient(create_app(tmp_path)) as c:
        cfg = c.put('/api/ai/config', json={'provider': 'groq', 'model': 'openai/gpt-oss-20b'})
        assert cfg.json()['configured'] and DUMMY not in cfg.text
        doc = c.post('/api/documents', files={'file': ('synthetic.txt', '데이터베이스에 과도한 권한을 부여하면 보안 위험이 증가한다.'.encode())}).json()['document']
        assert c.post('/api/documents/'+doc['id']+'/analyze', json={'consent': False}).status_code == 403
        assert calls == []
        approve(c)
        assert c.post('/api/documents/'+doc['id']+'/analyze', json={'consent': True}).status_code == 200
        for _ in range(200):
            if c.get('/api/semantic/status').json()['indexed'] == 1:
                break
            time.sleep(.1)
        question = {'question': '데이터베이스 권한 보안'}
        prepared = c.post('/api/rag/prepare', json=question).json()
        assert prepared['sources']
        body = {**question, 'evidence_token': prepared['evidence_token'], 'consent_doc_ids': []}
        assert c.post('/api/rag/answer', json=body).status_code == 403
        assert calls == ['analysis']  # Summary consent does not authorize RAG.
        body['consent_doc_ids'] = [doc['id']]
        result = c.post('/api/rag/answer', json=body)
        assert result.json()['status'] == 'answered' and calls == ['analysis', 'rag']
        assert DUMMY not in result.text
    assert DUMMY not in caplog.text + capsys.readouterr().out
