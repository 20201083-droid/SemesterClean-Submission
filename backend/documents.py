import hashlib
import re
import sqlite3
import uuid
from datetime import datetime, timezone
from pathlib import Path

from fastapi import APIRouter, File, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from .app import connect
from .extraction import extract

router = APIRouter(prefix="/api")
TYPES = {".pdf": "application/pdf", ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document", ".txt": "text/plain", ".md": "text/plain"}
TYPES.update({'.pptx':'application/vnd.openxmlformats-officedocument.presentationml.presentation','.xlsx':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg'})
MAX_BYTES = 50 * 1024 * 1024


def find(app, doc_id):
    try:
        uuid.UUID(doc_id)
    except ValueError:
        raise HTTPException(404, "등록되지 않은 문서입니다.")
    with connect(app) as db:
        row = db.execute("SELECT * FROM documents WHERE id=?", (doc_id,)).fetchone()
    if row is None:
        raise HTTPException(404, "문서를 찾을 수 없습니다.")
    return dict(row)


def public(row):
    row = dict(row)
    row["original_url"] = f"/api/documents/{row['id']}/original"
    return row


@router.post("/documents")
def upload(request: Request, file: UploadFile = File(...)):
    from .folders import lock
    with lock:
        return register_upload(request,file)


def register_upload(request: Request, file: UploadFile):
    filename = (file.filename or "").replace("\\", "/").rsplit("/", 1)[-1]
    if not filename or len(filename) > 240 or re.search(r'[\x00-\x1f<>:"|?*]', filename):
        raise HTTPException(400, "파일명이 올바르지 않습니다.")
    ext = Path(filename).suffix.lower()
    if ext not in TYPES:
        raise HTTPException(415, "PDF, DOCX, TXT, MD, PPTX, XLSX, PNG, JPG만 지원합니다.")
    ident = str(uuid.uuid4())
    folder = request.app.state.root / "originals"
    temp = folder / (ident + ".part")
    target = folder / (ident + ext)
    digest = hashlib.sha256()
    size = 0
    try:
        with temp.open("xb") as out:
            while chunk := file.file.read(1024 * 1024):
                size += len(chunk)
                if size > MAX_BYTES:
                    raise HTTPException(413, "파일은 최대 50MB까지 지원합니다.")
                digest.update(chunk)
                out.write(chunk)
        sha = digest.hexdigest()
        with connect(request.app) as db:
            duplicate = db.execute("SELECT * FROM documents WHERE sha256=?", (sha,)).fetchone()
        if duplicate:
            if duplicate['source']=='linked':
                promoted=(folder/duplicate['stored_name']).resolve()
                if promoted.parent!=folder.resolve():
                    raise HTTPException(403,'허용되지 않은 보관 경로입니다.')
                temp.replace(promoted)
                with connect(request.app) as db:
                    db.execute("UPDATE documents SET source='upload',source_path='' WHERE id=?",(duplicate['id'],))
                return {'document':public(find(request.app,duplicate['id'])),'duplicate':True}
            return {"document": public(duplicate), "duplicate": True}
        temp.replace(target)
        try:
            content, status, error = extract(target, ext[1:].upper())
        except Exception as exc:
            content, status = "", "failed"
            error = str(exc) if isinstance(exc, (ValueError, UnicodeDecodeError)) else "파일 본문 추출에 실패했습니다. 형식과 손상 여부를 확인하세요."
        row = (ident, filename, ext[1:].upper(), datetime.now(timezone.utc).isoformat(), target.name, content, status, error, sha)
        try:
            with connect(request.app) as db:
                db.execute("INSERT INTO documents(id,filename,type,created,stored_name,content,status,error,sha256) VALUES(?,?,?,?,?,?,?,?,?)", row)
        except sqlite3.IntegrityError:
            target.unlink(missing_ok=True)  # Only this request's generated copy, never the user's file.
            with connect(request.app) as db:
                duplicate = db.execute("SELECT * FROM documents WHERE sha256=?", (sha,)).fetchone()
            if duplicate:
                return {"document": public(duplicate), "duplicate": True}
            raise
        except Exception:
            target.unlink(missing_ok=True)
            raise
        return {"document": public(find(request.app, ident)), "duplicate": False}
    finally:
        temp.unlink(missing_ok=True)
        file.file.close()


@router.get("/documents")
def listing(request: Request, q: str = Query("", max_length=300), kind: str = "", category: str = "", sort: str = 'relevance', limit: int = Query(50, ge=1, le=100), offset: int = Query(0, ge=0)):
    terms = q.split()[:20]
    long = [t for t in terms if len(t) >= 3]
    short = [t for t in terms if len(t) < 3]
    source = "documents d"
    clauses, args = [], []
    if long:
        source += " JOIN documents_fts ON documents_fts.rowid=d.rowid"
        clauses.append("documents_fts MATCH ?")
        args.append(" AND ".join('"' + t.replace('"', '""') + '"' for t in long))
    for term in short:
        clauses.append("(d.filename || ' ' || d.content || ' ' || d.note) LIKE ? ESCAPE '\\'")
        args.append("%" + term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%")
    if kind:
        clauses.append("d.type=?")
        args.append(kind.upper())
    if category:
        clauses.append("COALESCE(NULLIF(d.category,''),'미분류')=?")
        args.append(category)
    where = " WHERE " + " AND ".join(clauses) if clauses else ""
    order = " ORDER BY bm25(documents_fts), d.created DESC" if long else " ORDER BY d.created DESC"
    if sort=='name':order=' ORDER BY d.filename COLLATE NOCASE'
    if sort=='old':order=' ORDER BY d.created ASC'
    if sort=='new':order=' ORDER BY d.created DESC'
    snippet = "substr(d.content,max(1,instr(lower(d.content),lower(?))-70),250)"
    with connect(request.app) as db:
        total = db.execute("SELECT count(*) FROM " + source + where, args).fetchone()[0]
        rows = db.execute("SELECT d.id,d.filename,d.type,d.created,d.status,d.error,d.sha256,d.stored_name,d.source,d.source_path,d.source_url,d.category,d.category_id,d.category_source,d.ai_category_id,d.ai_category,d.tags,d.ai_status," + snippet + " AS excerpt FROM " + source + where + order + " LIMIT ? OFFSET ?", [terms[0] if terms else "", *args, limit, offset]).fetchall()
    return {"items": [public(r) for r in rows], "total": total, "limit": limit, "offset": offset, "search_mode": "본문 키워드 검색"}


@router.get("/documents/{doc_id}")
def detail(request: Request, doc_id: str):
    with connect(request.app) as db:
        db.execute('UPDATE documents SET viewed_at=? WHERE id=?',(datetime.now(timezone.utc).isoformat(),doc_id))
    return public(find(request.app, doc_id))


class Note(BaseModel):
    note: str = Field(max_length=10000)


@router.patch("/documents/{doc_id}/note")
def note(request: Request, doc_id: str, body: Note):
    find(request.app, doc_id)
    with connect(request.app) as db:
        db.execute("UPDATE documents SET note=? WHERE id=?", (body.note, doc_id))
    return public(find(request.app, doc_id))


@router.get("/documents/{doc_id}/original")
def original(request: Request, doc_id: str):
    doc = find(request.app, doc_id)
    root = (request.app.state.root / "originals").resolve()
    target = (root / doc["stored_name"]).resolve()
    if doc['source']=='linked':
        with connect(request.app) as db:
            locations=db.execute('SELECT f.path,r.path AS root FROM folder_files f JOIN folders r ON r.id=f.folder_id WHERE f.doc_id=? AND r.enabled=1',(doc_id,)).fetchall()
        target=next((Path(r['path']).resolve() for r in locations if Path(r['path']).is_file() and Path(r['path']).resolve().is_relative_to(Path(r['root']).resolve())),None)
        if target is None:
            raise HTTPException(404,'연결 원본이 이동·삭제되었거나 폴더가 오프라인입니다.')
    elif target.parent != root:
        raise HTTPException(403, "허용되지 않은 파일 경로입니다.")
    if target.suffix.lower() not in TYPES:
        raise HTTPException(403,'허용되지 않은 파일 형식입니다.')
    if not target.is_file():
        raise HTTPException(404, "보관된 원본을 찾을 수 없습니다.")
    ext = target.suffix.lower()
    return FileResponse(target, media_type=TYPES[ext], filename=doc["filename"], content_disposition_type="inline" if ext == ".pdf" else "attachment", headers={"X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox"})


def remove_document(app, doc_id, exclude=True):
    doc = find(app, doc_id)
    root = (app.state.root / 'originals').resolve()
    target = (root / doc['stored_name']).resolve()
    if doc['source'] != 'linked' and target.parent != root:
        raise HTTPException(403, '보관소 밖의 파일은 정리할 수 없습니다.')
    with connect(app) as db:
        if exclude:
            for row in db.execute('SELECT folder_id,path FROM folder_files WHERE doc_id=?', (doc_id,)):
                db.execute('INSERT OR IGNORE INTO exclusions VALUES(?,?)', (row['folder_id'], row['path']))
                db.execute('INSERT OR IGNORE INTO excluded_hashes VALUES(?,?)',(row['folder_id'],doc['sha256']))
        db.execute('DELETE FROM documents WHERE id=?', (doc_id,))
    # Never unlink linked originals. Only server-generated storage names are eligible.
    if doc['source'] != 'linked' and target.is_file():
        target.unlink()


@router.delete('/documents/{doc_id}')
def remove(request: Request, doc_id: str, confirm: bool = False):
    if not confirm:
        raise HTTPException(400, '제거 확인이 필요합니다.')
    from .folders import lock
    with lock:
        remove_document(request.app, doc_id)
    return {'removed': True}
