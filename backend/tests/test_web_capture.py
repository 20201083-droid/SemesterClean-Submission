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


def test_public_redirect_revalidates_private_destination(monkeypatch):
    opened=[]
    monkeypatch.setattr(web_capture.socket,'getaddrinfo',lambda host,port,**kw:[(2,1,6,'',('127.0.0.1' if host=='127.0.0.1' else '93.184.216.34',port))])
    class Connection:
        def __init__(self,host,*args,**kwargs):opened.append(host)
        def request(self,*args,**kwargs):pass
        def getresponse(self):return self
        status=302
        def getheader(self,key):return 'http://127.0.0.1/admin'
        def close(self):pass
    monkeypatch.setattr(web_capture.http.client,'HTTPSConnection',Connection)
    with pytest.raises(ValueError,match='네트워크'):web_capture.capture('https://safe.example/')
    assert opened==['safe.example']


def test_mixed_public_private_dns_is_blocked(monkeypatch):
    monkeypatch.setattr(web_capture.socket,'getaddrinfo',lambda *a,**k:[(2,1,6,'',('93.184.216.34',443)),(2,1,6,'',('10.0.0.1',443))])
    with pytest.raises(ValueError):web_capture.destination('https://safe.example/')
