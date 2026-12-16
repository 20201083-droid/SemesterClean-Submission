"""Read-only periodic reconciliation. Does not write to monitored directories."""
import hashlib
import os
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel
from .app import connect
from .documents import TYPES, MAX_BYTES, remove_document
from .extraction import extract

router = APIRouter(prefix='/api/folders')
lock = threading.RLock()


def now():
    return datetime.now(timezone.utc).isoformat()


def scan(app):
    with lock:
        with connect(app) as db:
            folders = db.execute('SELECT * FROM folders WHERE enabled=1').fetchall()
        for folder in folders:
            root = Path(folder['path'])
            try:
                if not root.is_dir():
                    raise OSError('폴더가 오프라인이거나 삭제되었습니다.')
                seen = set()
                errors = []
                for base, dirs, files in os.walk(root, followlinks=False, onerror=lambda e: errors.append(str(e))):
                    dirs[:] = [d for d in dirs if d not in {'.git','.venv','node_modules'} and not Path(base,d).is_symlink() and Path(base,d).resolve().is_relative_to(root)]
                    for name in files:
                        file = Path(base, name)
                        if file.is_symlink() or file.suffix.lower() not in TYPES:
                            continue
                        resolved = file.resolve()
                        if not resolved.is_relative_to(root):
                            continue
                        path = str(resolved)
                        seen.add(path)
                        with connect(app) as db:
                            if db.execute('SELECT 1 FROM exclusions WHERE folder_id=? AND path=?', (folder['id'],path)).fetchone():
                                continue
                        try:
                            stat = file.stat()
                            if stat.st_size > MAX_BYTES:
                                continue
                            # Two stable observations reduce indexing incomplete editor writes.
                            signature = (stat.st_size, stat.st_mtime_ns)
                            key = (folder['id'], path)
                            if app.state.observed.get(key) != signature:
                                app.state.observed[key] = signature
                                continue
                            with connect(app) as db:
                                current=db.execute('SELECT d.status FROM documents d JOIN folder_files f ON f.doc_id=d.id WHERE f.folder_id=? AND f.path=?',(folder['id'],path)).fetchone()
                            if app.state.indexed.get(key)==signature and current and current['status']!='missing':
                                continue
                            sha = hashlib.sha256(file.read_bytes()).hexdigest()
                            with connect(app) as db:
                                if db.execute('SELECT 1 FROM excluded_hashes WHERE folder_id=? AND sha256=?',(folder['id'],sha)).fetchone():continue
                                row = db.execute('SELECT d.* FROM documents d JOIN folder_files f ON f.doc_id=d.id WHERE f.folder_id=? AND f.path=?', (folder['id'],path)).fetchone()
                                if row and row['sha256'] == sha:
                                    if row['status']!='missing':
                                        app.state.indexed[key]=signature
                                        continue
                                existing = db.execute('SELECT * FROM documents WHERE sha256=?', (sha,)).fetchone()
                            if existing:
                                ident = existing['id']
                                if existing['status']=='missing':
                                    content,status,error=extract(file,file.suffix[1:].upper())
                                    with connect(app) as db:db.execute('UPDATE documents SET status=?,error=?,filename=?,source_path=? WHERE id=?',(status,error,file.name,path,ident))
                                if existing['source']=='linked' and not Path(existing['source_path']).is_file():
                                    with connect(app) as db:
                                        db.execute('UPDATE documents SET filename=?,source_path=?,status=? WHERE id=?', (file.name,path,'ready' if existing['content'] else 'no_text',ident))
                            else:
                                try:
                                    content, status, error = extract(file, file.suffix[1:].upper())
                                except Exception:
                                    content,status,error = '', 'failed','본문 추출에 실패했습니다. 파일 형식·잠금 상태를 확인하세요.'
                                if (file.stat().st_size,file.stat().st_mtime_ns) != signature:
                                    app.state.observed.pop(key,None)
                                    continue
                                with connect(app) as db:
                                    references=db.execute('SELECT count(*) FROM folder_files WHERE doc_id=?',(row['id'],)).fetchone()[0] if row else 0
                                if row and row['source']=='linked' and references==1:
                                    ident=row['id']
                                    with connect(app) as db:
                                        db.execute("UPDATE documents SET filename=?,content=?,sha256=?,status=?,error=?,summary='',tags='[]',category=CASE WHEN category_source='manual' THEN category ELSE '' END,category_id=CASE WHEN category_source='manual' THEN category_id ELSE 'uncategorized' END,ai_category_id=NULL,ai_category='',ai_status='not_requested' WHERE id=?", (file.name,content,sha,status,error,ident))
                                else:
                                    ident=str(uuid.uuid4())
                                    with connect(app) as db:
                                        db.execute('INSERT INTO documents(id,filename,type,created,stored_name,content,status,error,sha256,source,source_path) VALUES(?,?,?,?,?,?,?,?,?,?,?)', (ident,file.name,file.suffix[1:].upper(),now(),ident+file.suffix.lower(),content,status,error,sha,'linked',path))
                            with connect(app) as db:
                                db.execute('INSERT OR REPLACE INTO folder_files VALUES(?,?,?)',(folder['id'],path,ident))
                                if row and row['id']!=ident and row['source']=='linked' and not db.execute('SELECT 1 FROM folder_files WHERE doc_id=?',(row['id'],)).fetchone():
                                    db.execute("UPDATE documents SET status='missing',error='원본 내용이 변경되어 다른 문서로 연결되었습니다.' WHERE id=?",(row['id'],))
                                elif row and row['id']!=ident and row['source']=='linked':
                                    alias=db.execute('SELECT path FROM folder_files WHERE doc_id=? LIMIT 1',(row['id'],)).fetchone()
                                    db.execute('UPDATE documents SET source_path=?,filename=?,type=? WHERE id=?',(alias['path'],Path(alias['path']).name,Path(alias['path']).suffix[1:].upper(),row['id']))
                            app.state.indexed[key]=signature
                        except (OSError, ValueError) as exc:
                            errors.append(str(exc))
                with connect(app) as db:
                    known = db.execute('SELECT * FROM folder_files WHERE folder_id=?',(folder['id'],)).fetchall()
                    for old in known:
                        if old['path'] not in seen and not errors:
                            if db.execute('SELECT count(*) FROM folder_files WHERE doc_id=?',(old['doc_id'],)).fetchone()[0]>1:
                                db.execute('DELETE FROM folder_files WHERE folder_id=? AND path=?',(folder['id'],old['path']))
                            else:
                                db.execute("UPDATE documents SET status='missing',error='연결 원본이 이동되거나 삭제되었습니다.' WHERE id=? AND source='linked'",(old['doc_id'],))
                    db.execute('UPDATE folders SET status=?,error=?,last_scan=? WHERE id=?', ('감시 중' if not errors else '일부 접근 실패', '; '.join(errors)[:1000],now(),folder['id']))
            except Exception as exc:
                with connect(app) as db:
                    db.execute("UPDATE folders SET status='오프라인 / 처리 오류',error=?,last_scan=? WHERE id=?", (str(exc)[:1000],now(),folder['id']))


def monitor(app, stop):
    app.state.observed = {}
    app.state.indexed = {}
    while not stop.is_set():
        scan(app)
        stop.wait(max(.1,float(os.environ.get('SEMESTERCLEAN_SCAN_INTERVAL','2'))))


class Folder(BaseModel):
    path: str


@router.get('')
def listing(request: Request):
    with connect(request.app) as db:
        return [dict(r) for r in db.execute('SELECT * FROM folders WHERE enabled=1')]


@router.post('')
def add(request: Request, body: Folder):
    root = Path(body.path).expanduser()
    if not root.is_absolute() or not root.is_dir() or root.is_symlink():
        raise HTTPException(400,'접근 가능한 실제 절대 폴더 경로를 입력하세요.')
    root=root.resolve()
    store=request.app.state.root
    if root.is_relative_to(store) or store.is_relative_to(root):
        raise HTTPException(400,'앱 저장소 또는 그 상위 폴더는 연결할 수 없습니다.')
    with lock, connect(request.app) as db:
        existing=db.execute('SELECT * FROM folders WHERE path=?',(str(root),)).fetchone()
        ident=existing['id'] if existing else str(uuid.uuid4())
        db.execute("INSERT INTO folders(id,path) VALUES(?,?) ON CONFLICT(path) DO UPDATE SET enabled=1,status='대기',error=''",(ident,str(root)))
    return {'id':ident,'path':str(root),'status':'대기 · 두 번의 안정성 확인 후 자동 색인'}


@router.delete('/{ident}')
def disconnect(request: Request, ident: str):
    with lock:
        with connect(request.app) as db:
            docs=db.execute('SELECT doc_id FROM folder_files WHERE folder_id=?',(ident,)).fetchall()
            db.execute('UPDATE folders SET enabled=0 WHERE id=?',(ident,))
            db.execute('DELETE FROM folder_files WHERE folder_id=?',(ident,))
        for doc in docs:
            with connect(request.app) as db:
                row=db.execute('SELECT source FROM documents WHERE id=?',(doc['doc_id'],)).fetchone()
                other=db.execute('SELECT 1 FROM folder_files WHERE doc_id=?',(doc['doc_id'],)).fetchone()
            if row and row['source']=='linked' and not other:
                remove_document(request.app,doc['doc_id'],exclude=False)
            elif row and row['source']=='linked' and other:
                with connect(request.app) as db:
                    alias=db.execute('SELECT path FROM folder_files WHERE doc_id=? LIMIT 1',(doc['doc_id'],)).fetchone()
                    db.execute('UPDATE documents SET source_path=?,filename=?,type=? WHERE id=?',(alias['path'],Path(alias['path']).name,Path(alias['path']).suffix[1:].upper(),doc['doc_id']))
    return {'disconnected':True,'originals_untouched':True}


@router.post('/{ident}/reset-exclusions')
def reset_exclusions(request:Request,ident:str):
    with lock,connect(request.app) as db:
        db.execute('DELETE FROM exclusions WHERE folder_id=?',(ident,))
        db.execute('DELETE FROM excluded_hashes WHERE folder_id=?',(ident,))
    return {'reset':True}
