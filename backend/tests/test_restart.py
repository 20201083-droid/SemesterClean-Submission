import os
import socket
import subprocess
import sys
import time
from pathlib import Path

import httpx

from backend.tests.test_documents import fixtures


def test_process_restart_preserves_all_real_formats(tmp_path):
    fixtures(tmp_path)
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    url = f"http://127.0.0.1:{port}"
    env = {**os.environ, "SEMESTERCLEAN_DATA_DIR": str(tmp_path / "persist"), 'SEMESTERCLEAN_SCAN_INTERVAL':'.1'}
    watched=tmp_path/'watched';watched.mkdir()
    (watched/'keep.txt').write_text('폴더연결재시작검증',encoding='utf-8')
    (watched/'exclude.md').write_text('제외재시작고유문장',encoding='utf-8')
    def until(query,count):
        for _ in range(100):
            if httpx.get(url+'/api/documents',params={'q':query}).json()['total']==count:return
            time.sleep(.1)
        raise AssertionError('폴더 자동 색인 확인 실패')

    def indexed(count):
        for _ in range(200):
            state=httpx.get(url+'/api/semantic/status').json()
            if state['indexed']==count:return
            time.sleep(.1)
        raise AssertionError(state)

    def start():
        process = subprocess.Popen([sys.executable, "-m", "uvicorn", "backend.app:create_app", "--factory", "--host", "127.0.0.1", "--port", str(port)], cwd=Path(__file__).resolve().parents[2], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(100):
            try:
                if httpx.get(url + "/api/health", timeout=1).status_code == 200:
                    return process
            except httpx.HTTPError:
                pass
            if process.poll() is not None:
                raise AssertionError("검증 서버가 기동하지 못했습니다.")
            time.sleep(.1)
        process.terminate()
        process.wait(timeout=10)
        raise AssertionError("검증 서버 시작 시간 초과")

    process = start()
    ids = []
    try:
        for ext in ("txt", "md", "docx", "pdf"):
            file = tmp_path / ("source." + ext)
            with file.open("rb") as stream:
                response = httpx.post(url + "/api/documents", files={"file": (file.name, stream)}, timeout=20)
            doc = response.json()["document"]
            assert doc["status"] == "ready"
            ids.append((doc["id"], file.read_bytes()))
            assert httpx.patch(url + f"/api/documents/{doc['id']}/note", json={"note": "프로세스재시작검증"}).status_code == 200
        folder=httpx.post(url+'/api/folders',json={'path':str(watched)}).json()
        until('폴더연결재시작검증',1);until('제외재시작고유문장',1)
        excluded=httpx.get(url+'/api/documents',params={'q':'제외재시작고유문장'}).json()['items'][0]
        assert httpx.delete(url+'/api/documents/'+excluded['id']+'?confirm=true').status_code==200
        indexed(5)
        before=httpx.get(url+'/api/search',params={'q':'기밀성'}).json()
        assert all(ident in {d['id'] for d in before['items']} for ident,_ in ids)
    finally:
        process.terminate()
        process.wait(timeout=10)
    process = start()
    try:
        assert httpx.get(url + "/api/documents", params={"q": "기밀성"}).json()["total"] == 4
        assert httpx.get(url+'/api/folders').json()[0]['id']==folder['id']
        indexed(5)
        after=httpx.get(url+'/api/search',params={'q':'기밀성'}).json()
        assert after['mode']=='hybrid'
        assert {d['id'] for d in before['items']}=={d['id'] for d in after['items']}
        until('폴더연결재시작검증',1);until('제외재시작고유문장',0)
        (watched/'keep.txt').write_text('재실행뒤변경고유문장',encoding='utf-8')
        until('재실행뒤변경고유문장',1)
        assert (watched/'exclude.md').exists()
        for ident, original in ids:
            assert httpx.get(url + f"/api/documents/{ident}").json()["note"] == "프로세스재시작검증"
            assert httpx.get(url + f"/api/documents/{ident}/original").content == original
    finally:
        process.terminate()
        process.wait(timeout=10)
