"""Server-owned original evidence, including real PDF extraction formatting."""
import json
import httpx
import pymupdf
import pytest
from fastapi.testclient import TestClient
from backend.app import create_app
from backend import rag
from backend.tests.policy_helpers import approve


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv('GROQ_API_KEY', 'test-only')
    monkeypatch.setenv('SEMESTERCLEAN_MODEL_DIR', str(tmp_path / 'missing'))
    with TestClient(create_app(tmp_path / 'data')) as c:
        c.put('/api/ai/config', json={'provider': 'groq', 'model': 'test-model'})
        with pymupdf.open() as pdf:
            pdf.new_page().insert_textbox(pymupdf.Rect(30,30,560,600), '13주차 공개 수업 자료\nMQTT는 발행과 구독으로 메시지를 전달합니다.\n실습 토픽은 sensors/temperature 입니다.', fontname='korea')
            binary = pdf.tobytes()
        doc = c.post('/api/documents', files={'file': ('public_13주차.pdf', binary)}).json()['document']
        assert doc['status'] == 'ready'
        approve(c)
        yield c, doc


def test_evidence_id_uses_real_original_and_keeps_legacy_contract(client, monkeypatch):
    c, doc = client
    question = {'question': '13주차 자료의 주요 내용을 요약해줘'}
    prepared = c.post('/api/rag/prepare', json=question).json()
    assert len(prepared['sources']) == 1
    monkeypatch.setattr(rag, 'generate', lambda *args: json.dumps({'answer': 'MQTT 발행과 구독을 학습합니다.', 'citations': [{'evidence_id': 'E1'}, {'evidence_id': 'E1'}]}))
    result = c.post('/api/rag/ask', json=question)
    assert result.status_code == 200
    body = result.json()
    assert body['status'] == 'answered' and body['generation_attempted']
    assert len(body['citations']) == 1
    assert body['citations'][0]['quote'] == prepared['sources'][0]['text']
    assert body['citations'][0]['quote'] in doc['content']
    assert body['citations'][0]['id'] == doc['id']
    assert c.get('/api/documents/'+body['citations'][0]['id']).status_code == 200
    monkeypatch.setattr(rag, 'generate', lambda *args: json.dumps({'answer': '원문 확인', 'citations': [{'id': doc['id'], 'quote': prepared['sources'][0]['text']}]}))
    assert c.post('/api/rag/ask', json=question).json()['status'] == 'answered'


@pytest.mark.parametrize('citation', [
    {'evidence_id': 'E999'},
    {'evidence_id': 'E1', 'id': 'another-document'},
    {'evidence_id': 'E1', 'quote': '문서에 없는 가짜 인용문'},
    {'id': 'another-document', 'quote': '가짜 근거'},
])
def test_unknown_or_invented_evidence_is_still_rejected(client, monkeypatch, citation):
    c, _ = client
    monkeypatch.setattr(rag, 'generate', lambda *a: json.dumps({'answer': '표시하면 안 되는 답변', 'citations': [citation]}))
    response = c.post('/api/rag/ask', json={'question': '13주차 자료의 주요 내용을 요약해줘'})
    assert response.status_code == 502
    assert '인용' in response.json()['detail']
    assert '표시하면 안 되는 답변' not in response.text


def test_no_evidence_distinguishes_no_call_from_provider_abstention(client, monkeypatch):
    c, _ = client
    calls = []
    def no_answer(*args):
        calls.append(1)
        return json.dumps({'answer': '근거 부족', 'citations': []})
    monkeypatch.setattr(rag, 'generate', no_answer)
    result = c.post('/api/rag/ask', json={'question': '99주차 자료를 요약해줘'}).json()
    assert result['status'] == 'insufficient_evidence' and not result['generation_attempted'] and not calls
    result = c.post('/api/rag/ask', json={'question': '13주차 자료를 요약해줘'}).json()
    assert result['status'] == 'insufficient_evidence' and result['generation_attempted'] and len(calls) == 1


def test_provider_prompt_requests_only_server_catalog_ids(monkeypatch):
    captured = []
    def handler(request):
        body = json.loads(request.content)
        captured.append(body)
        return httpx.Response(200, json={'choices': [{'message': {'content': '{"answer":"ok","citations":[{"evidence_id":"E1"}]}'}}]})
    real_client = httpx.Client
    monkeypatch.setattr(rag.httpx, 'Client', lambda **kw: real_client(transport=httpx.MockTransport(handler), **kw))
    result = rag.generate({'provider': 'groq', 'model': 'test'}, 'test-only', '공개 질문', [{'id': 'public-id', 'filename': 'public.txt', 'text': '공개 본문\n줄바꿈'}])
    assert json.loads(result)['citations'] == [{'evidence_id': 'E1'}]
    sent = json.loads(captured[0]['messages'][1]['content'])['document_excerpts'][0]
    assert sent == {'id': 'public-id', 'filename': 'public.txt', 'text': '공개 본문\n줄바꿈', 'evidence_id': 'E1'}
    assert 'quote' not in sent and 'source_path' not in sent and 'note' not in sent


def test_keywords_and_single_character_are_valid_questions(client, monkeypatch):
    c, _ = client
    c.post('/api/documents', files={'file': ('public-wiringpi.txt', '공개 검증용 WiringPi 라이브러리설치 자료. 실습 안내의 설치 절차를 확인합니다.'.encode())})
    monkeypatch.setattr(rag, 'generate', lambda *a: json.dumps({'answer': '자료의 설치 절차를 확인합니다.', 'citations': [{'evidence_id': 'E1'}]}))
    response = c.post('/api/rag/ask', json={'question': 'wiringPi 라이브러리설치'})
    assert response.status_code == 200 and response.json()['status'] == 'answered'
    for question in ('왜', '?'):
        response = c.post('/api/rag/ask', json={'question': question})
        assert response.status_code == 200
        assert response.json()['status'] == 'insufficient_evidence'
    assert c.post('/api/rag/ask', json={'question': '   '}).status_code == 422
