from fastapi.testclient import TestClient
from backend.app import create_app, connect


def test_category_alone_and_generic_boilerplate_are_not_connections(tmp_path):
    app = create_app(tmp_path)
    with TestClient(app) as c:
        docs = []
        for text in ['비개인 합성 시연 자료입니다. 자료입니다. 접근통제 최소권한 인증정책', '비개인 합성 시연 자료입니다. 자료입니다. 오븐 버터 설탕 케이크', '접근통제 최소권한 인증정책 실습 역할권한']:
            docs.append(c.post('/api/documents', files={'file': ('sample.txt', text.encode())}).json()['document'])
        with connect(app) as db:
            db.execute("UPDATE documents SET category='학교'")
        result = c.get('/api/documents/' + docs[0]['id'] + '/related').json()
        assert [d['id'] for d in result['items']] == [docs[2]['id']]
        assert any('보조 근거' in r for r in result['items'][0]['reasons'])
        assert all('같은 태그' not in r for r in result['items'][0]['reasons'])
