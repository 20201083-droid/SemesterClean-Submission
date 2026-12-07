import pytest
from fastapi.testclient import TestClient
from backend.app import create_app
from backend import web_capture


@pytest.mark.parametrize('url',['http://127.0.0.1/','http://localhost/','http://169.254.169.254/','http://[::1]/','file:///etc/passwd','http://user:pass@example.com/','http://example.com:8000/'])
def test_ssrf_blocked(url):
    with pytest.raises(ValueError):web_capture.destination(url)


def test_capture_storage_and_private_redirect(tmp_path,monkeypatch):
    with TestClient(create_app(tmp_path/'data')) as c:
        assert c.post('/api/urls',json={'url':'http://127.0.0.1:8000/api/health'}).status_code==422
        monkeypatch.setattr(web_capture,'capture',lambda url:('테스트웹페이지실제본문','https://example.com/'))
        doc=c.post('/api/urls',json={'url':'https://example.com/'}).json()['document']
        assert doc['source']=='url' and doc['type']=='URL'
        assert c.get('/api/documents',params={'q':'테스트웹페이지'}).json()['total']==1
        assert c.get(doc['original_url']).content.decode()=='테스트웹페이지실제본문'
