"""Public HTTP-only capture with validated, pinned IP connections and bounded bodies."""
import http.client
import ipaddress
import socket
import ssl
from io import BytesIO
from html.parser import HTMLParser
from urllib.parse import urlparse, urljoin
from fastapi import APIRouter, HTTPException, Request, UploadFile
from pydantic import BaseModel, Field
from .documents import upload, find, public
from .app import connect

router=APIRouter(prefix='/api')


def destination(url):
    parsed=urlparse(url)
    if parsed.scheme not in {'http','https'} or not parsed.hostname or parsed.username or parsed.password:
        raise ValueError('인증 정보가 없는 http/https 주소만 허용합니다.')
    port=parsed.port or (443 if parsed.scheme=='https' else 80)
    if port not in {80,443}:raise ValueError('공개 웹의 80/443 포트만 허용합니다.')
    host=parsed.hostname.encode('idna').decode('ascii')
    addresses=socket.getaddrinfo(host,port,type=socket.SOCK_STREAM)
    if not addresses:raise ValueError('주소를 확인할 수 없습니다.')
    for address in addresses:
        ip=ipaddress.ip_address(address[4][0])
        if not ip.is_global or getattr(ip,'teredo',None) or getattr(ip,'sixtofour',None):
            raise ValueError('로컬·사설·예약 네트워크 주소는 수집하지 않습니다.')
    return parsed,host,port,addresses[0][4][0]


class Text(HTMLParser):
    def __init__(self):super().__init__();self.parts=[];self.ignored=0
    def handle_starttag(self,tag,attrs):
        if tag in {'script','style','noscript'}:self.ignored+=1
    def handle_endtag(self,tag):
        if tag in {'script','style','noscript'}:self.ignored=max(0,self.ignored-1)
    def handle_data(self,data):
        if not self.ignored and data.strip():self.parts.append(data.strip())


def capture(url):
    for _ in range(4):
        parsed,host,port,ip=destination(url)
        if parsed.scheme=='https':connection=http.client.HTTPSConnection(host,port,timeout=12,context=ssl.create_default_context())
        else:connection=http.client.HTTPConnection(host,port,timeout=12)
        # Host header and TLS certificate retain the public hostname. Socket uses
        # only the previously checked IP, preventing a second DNS resolution.
        connection._create_connection=lambda address,timeout=12,source_address=None:socket.create_connection((ip,port),timeout,source_address)
        try:
            connection.request('GET',(parsed.path or '/')+('?' + parsed.query if parsed.query else ''),headers={'User-Agent':'SemesterClean/1.0','Accept-Encoding':'identity'})
            response=connection.getresponse()
            if response.status in {301,302,303,307,308}:
                location=response.getheader('Location')
                if not location:raise ValueError('이동 주소가 없습니다.')
                url=urljoin(url,location)
                continue
            if response.status!=200:raise ValueError(f'페이지 접근 실패: HTTP {response.status} (인증·차단 여부를 확인하세요.)')
            if response.getheader('Content-Encoding','identity')!='identity':raise ValueError('압축된 응답은 현재 수집하지 않습니다.')
            mime=response.getheader('Content-Type','').split(';')[0]
            if mime not in {'text/html','text/plain','application/xhtml+xml'}:raise ValueError('텍스트 웹 페이지만 지원합니다.')
            raw=response.read(2_000_001)
            if len(raw)>2_000_000:raise ValueError('웹 본문은 최대 2MB까지 지원합니다.')
            content=raw.decode(response.headers.get_content_charset() or 'utf-8',errors='replace')
            if mime!='text/plain':
                parser=Text();parser.feed(content);content='\n'.join(parser.parts)
            if not content.strip():raise ValueError('확보할 수 있는 텍스트가 없습니다. 자바스크립트 실행은 지원하지 않습니다.')
            return content,url
        finally:connection.close()
    raise ValueError('페이지 이동 횟수가 제한을 초과했습니다.')


class URL(BaseModel):
    url:str=Field(min_length=1,max_length=2048)


@router.post('/urls')
def add(request:Request,body:URL):
    try:content,url=capture(body.url)
    except Exception as exc:
        message=str(exc) if isinstance(exc,ValueError) else '페이지 수집 실패: 네트워크·TLS·접근 제한을 확인하세요.'
        raise HTTPException(422,message)
    result=upload(request,UploadFile(filename='웹페이지_'+urlparse(url).hostname+'.md',file=BytesIO(content.encode('utf-8'))))
    if not result['duplicate']:
        with connect(request.app) as db:db.execute("UPDATE documents SET source='url',source_url=?,type='URL' WHERE id=?",(url,result['document']['id']))
        result['document']=public(find(request.app,result['document']['id']))
    return result
