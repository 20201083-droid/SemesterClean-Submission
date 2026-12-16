"""Public synthetic documents; both retrieval and relevance models are real."""
import pytest
import pymupdf
from fastapi.testclient import TestClient
from backend.app import create_app
from backend.tests.test_semantic_rag import wait_index
from backend import web_capture
from backend.rerank import Reranker


@pytest.fixture
def corpus(tmp_path, monkeypatch):
    with TestClient(create_app(tmp_path / 'data')) as client:
        docs = {}
        texts = {
            'security': '사용자에게 필요 이상의 데이터베이스 권한을 부여하면 보안 위험이 증가한다. 최소 권한 원칙을 적용해야 한다.',
            'cooking': '케이크에는 설탕과 버터를 넣어 오븐에서 굽는다.',
            'address': 'URL은 웹 자원의 위치를 나타내는 주소이다. 프로토콜, 호스트, 경로 및 쿼리로 구성된다.',
            'startup': '창업 아이디어를 검증하기 위해 고객을 인터뷰하고 시장 수요와 사업 모델을 확인한다.',
            'lecture13': 'IoT SW 13주차 수업은 MQTT 발행과 구독, 브로커, ESP32 센서와 토픽을 학습한다.',
            'pet': '반려견을 산책시키며 배변 훈련과 예방 접종을 관리한다.',
        }
        for name, text in texts.items():
            docs[name] = client.post('/api/documents', files={'file': (name+'.txt', text.encode())}).json()['document']
        with pymupdf.open() as pdf:
            pdf.new_page().insert_textbox(pymupdf.Rect(30,30,560,600), 'Qt 프로그램 실습. MainWindow { ui->setupUi(this); wiringPiSetupPhys(); } 센서와 GPIO 제어', fontname='korea')
            binary = pdf.tobytes()
        docs['iot'] = client.post('/api/documents', files={'file': ('IoTSW_14주차.pdf', binary)}).json()['document']
        # A deterministic capture transport; storage, extraction and indices remain real.
        monkeypatch.setattr(web_capture, 'capture', lambda url: ('YouTube 정보 보도자료 저작권 문의하기 크리에이터 광고 개발자', url))
        docs['web'] = client.post('/api/urls', json={'url': 'https://example.com/public-video'}).json()['document']
        wait_index(client, len(docs))
        yield client, docs


def test_short_topic_general_quality_and_not_type_special_case(corpus):
    client, docs = corpus
    for query, wanted, rejected in [
        ('URL', {'web', 'address'}, {'iot', 'security', 'cooking', 'startup', 'lecture13'}),
        ('보안', {'security'}, {'iot', 'web', 'cooking', 'startup'}),
        ('창업', {'startup'}, {'iot', 'web', 'cooking', 'security'}),
    ]:
        result = client.get('/api/search', params={'q': query}).json()
        found = {d['id'] for d in result['items']}
        assert {docs[k]['id'] for k in wanted} <= found, (query, result)
        assert not found & {docs[k]['id'] for k in rejected}, (query, result)
        assert result['relevance_check']['state'] == 'checked'
    # URL type matching does not hide ordinary documents actually discussing URLs.
    result = client.get('/api/search', params={'q': 'URL', 'kind': 'TXT'}).json()
    assert [d['id'] for d in result['items']] == [docs['address']['id']]
    assert client.get('/api/search', params={'q': 'example.com/public-video'}).json()['items'][0]['id'] == docs['web']['id']


def test_semantic_paraphrases_and_unknown_queries(corpus):
    client, docs = corpus
    for query, wanted in [
        ('DB 접근 권한을 과하게 줬을 때 위험성', 'security'),
        ('케익 만드는 법', 'cooking'),
        ('사업 시작 전에 고객 수요를 확인하는 방법', 'startup'),
        ('강아지', 'pet'),
    ]:
        result = client.get('/api/search', params={'q': query}).json()
        assert result['items'] and result['items'][0]['id'] == docs[wanted]['id'], (query, result)
        assert result['items'][0]['keyword_rank'] is None
        assert '의미 관련성 재검사 통과' in result['items'][0]['reasons']
    for query in ('목성 위성의 수와 대기 성분을 알려줘', '양자중력', '이거 찾아줘'):
        result = client.get('/api/search', params={'q': query}).json()
        assert result['total'] == 0, (query, result)
        assert '기억나는 주제' in result['notice']


def test_missing_relevance_model_preserves_exact_search(corpus, monkeypatch, tmp_path):
    client, docs = corpus
    monkeypatch.setenv('SEMESTERCLEAN_RERANK_MODEL_DIR', str(tmp_path / 'missing-reranker'))
    client.app.state.reranker = Reranker()
    assert not client.get('/api/semantic/status').json()['relevance']['installed']
    result = client.get('/api/search', params={'q': '보안'}).json()
    assert result['mode'] == 'keyword' and result['relevance_check']['state'] == 'unavailable'
    assert [d['id'] for d in result['items']] == [docs['security']['id']]
    assert result['warning']


def test_pagination_filters_note_and_delete(corpus):
    client, docs = corpus
    note = '메모고유표현검색'
    client.patch('/api/documents/'+docs['security']['id']+'/note', json={'note': note})
    assert client.get('/api/search', params={'q': note}).json()['items'][0]['id'] == docs['security']['id']
    all_items = client.get('/api/search', params={'q': 'URL', 'sort': 'name'}).json()['items']
    for offset, expected in enumerate(all_items):
        result = client.get('/api/search', params={'q': 'URL', 'sort': 'name', 'limit': 1, 'offset': offset}).json()
        assert result['total'] == len(all_items) and result['items'][0]['id'] == expected['id']
    client.delete('/api/documents/'+docs['web']['id']+'?confirm=true')
    result = client.get('/api/search', params={'q': 'URL'}).json()
    assert docs['web']['id'] not in {d['id'] for d in result['items']}


def test_only_verified_semantic_candidates_can_reach_later_pages(corpus, monkeypatch):
    client, docs = corpus
    source = docs['security']
    candidates = [{**source, 'id': 'candidate-'+str(i), 'excerpt': source['content'], 'semantic_score': .9} for i in range(55)]
    monkeypatch.setattr(client.app.state.semantic, 'search', lambda *a: candidates)
    monkeypatch.setattr(client.app.state.reranker, 'score', lambda q, ds: [1.] * len(ds))
    result = client.get('/api/search', params={'q': '동의어 평가 검색', 'limit': 100}).json()
    assert result['total'] == 40
    assert result['relevance_check']['evaluated'] == 40
    assert all(int(d['id'].split('-')[1]) < 40 for d in result['items'])
