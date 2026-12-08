from backend.tests.policy_helpers import approve
import json
import httpx
from fastapi.testclient import TestClient
from backend.app import create_app
from backend import rag


def test_safe_provider_timeout_and_citation_failures(tmp_path, monkeypatch, caplog):
    monkeypatch.setenv('SEMESTERCLEAN_MODEL_DIR', str(tmp_path / 'missing'))
    monkeypatch.setenv('GROQ_API_KEY', 'isolated-test-key')
    with TestClient(create_app(tmp_path / 'data')) as c:
        c.put('/api/ai/config', json={'provider': 'groq', 'model': 'test'})
        d = c.post('/api/documents', files={'file': ('public.txt', '접근통제는 최소 권한 원칙을 적용합니다.'.encode())}).json()['document']
        approve(c)
        question = {'question': '접근통제'}
        evidence = c.post('/api/rag/prepare', json=question).json()
        body = {**question, 'evidence_token': evidence['evidence_token'], 'consent_doc_ids': [d['id']]}
        sentinel = 'PRIVATE_PROVIDER_BODY_MUST_NOT_LEAK'
        req = httpx.Request('POST', 'https://example.invalid', headers={'Authorization': sentinel})
        errors = [
            (httpx.HTTPStatusError(sentinel, request=req, response=httpx.Response(429, request=req, text=sentinel)), 'HTTP 429'),
            (httpx.ReadTimeout(sentinel), '응답 시간'),
            (ValueError(sentinel), '형식 검증'),
        ]
        for error, message in errors:
            def fail(*args):
                raise error
            monkeypatch.setattr(rag, 'generate', fail)
            response = c.post('/api/rag/answer', json=body)
            assert response.status_code == 502 and message in response.json()['detail']
            assert sentinel not in response.text and sentinel not in caplog.text
        monkeypatch.setattr(rag, 'generate', lambda *a: json.dumps({'answer': '근거 없음', 'citations': [{'id': d['id'], 'quote': '실제 본문에 없는 문장'}]}))
        response = c.post('/api/rag/answer', json=body)
        assert response.status_code == 502 and '인용' in response.json()['detail']
        assert c.get('/api/search', params={'q': '접근통제'}).json()['total'] == 1
