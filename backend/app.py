"""Local document service with explicit, consent-gated external analysis."""
import os
import sqlite3
import threading
from contextlib import asynccontextmanager
from contextlib import contextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import JSONResponse
from starlette.middleware.trustedhost import TrustedHostMiddleware
from urllib.parse import urlparse

DEFAULT_DATA = Path(__file__).resolve().parents[1] / "local-data"


def create_app(data_dir=None):
    @asynccontextmanager
    async def lifespan(app):
        from .folders import monitor
        stop = threading.Event()
        worker = threading.Thread(target=monitor, args=(app, stop), daemon=True)
        worker.start()
        semantic_worker=threading.Thread(target=app.state.semantic.run,args=(stop,),daemon=True)
        semantic_worker.start()
        # Pay model startup cost before accepting the first search request.
        # An absent/broken optional model must not prevent local file management.
        try:
            app.state.reranker.warm()
        except Exception:
            pass
        from .automatic import monitor as automatic_monitor
        automatic_worker=threading.Thread(target=automatic_monitor,args=(app,stop),daemon=True)
        automatic_worker.start()
        yield
        stop.set()
        worker.join(timeout=10)
        semantic_worker.join(timeout=10)
        automatic_worker.join(timeout=3)

    app = FastAPI(title="SemesterClean Local Service", lifespan=lifespan)
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost", "testserver"])

    @app.middleware("http")
    async def local_only(request, call_next):
        origin = request.headers.get("origin")
        if origin and urlparse(origin).hostname not in {"127.0.0.1", "localhost"}:
            return JSONResponse({"detail": "로컬 화면의 요청만 허용합니다."}, status_code=403)
        try:
            content_length = int(request.headers.get("content-length", "0"))
        except ValueError:
            return JSONResponse({"detail": "잘못된 요청 크기입니다."}, status_code=400)
        if content_length > 51 * 1024 * 1024:
            return JSONResponse({"detail": "요청 크기 제한을 초과했습니다."}, status_code=413)
        return await call_next(request)
    app.state.root = Path(data_dir or os.environ.get("SEMESTERCLEAN_DATA_DIR", DEFAULT_DATA)).resolve()
    app.state.root.mkdir(parents=True, exist_ok=True)
    from .local_settings import load_private_keys
    app.state.private_ai_keys, app.state.private_ai_error = load_private_keys(app.state.root)
    (app.state.root / "originals").mkdir(exist_ok=True)
    with connect(app) as db:
        db.executescript("""
        CREATE TABLE IF NOT EXISTS documents (
          id TEXT PRIMARY KEY, filename TEXT NOT NULL, type TEXT NOT NULL,
          created TEXT NOT NULL, stored_name TEXT NOT NULL UNIQUE,
          content TEXT NOT NULL, status TEXT NOT NULL, error TEXT NOT NULL,
          sha256 TEXT NOT NULL UNIQUE, note TEXT NOT NULL DEFAULT '');
        CREATE VIRTUAL TABLE IF NOT EXISTS documents_fts USING fts5(
          filename, content, note, content='documents', content_rowid='rowid', tokenize='trigram');
        CREATE TRIGGER IF NOT EXISTS docs_insert AFTER INSERT ON documents BEGIN
          INSERT INTO documents_fts(rowid,filename,content,note) VALUES(new.rowid,new.filename,new.content,new.note);
        END;
        CREATE TRIGGER IF NOT EXISTS docs_update AFTER UPDATE ON documents BEGIN
          INSERT INTO documents_fts(documents_fts,rowid,filename,content,note) VALUES('delete',old.rowid,old.filename,old.content,old.note);
          INSERT INTO documents_fts(rowid,filename,content,note) VALUES(new.rowid,new.filename,new.content,new.note);
        END;
        """)

    @app.get("/api/health")
    def health():
        with connect(app) as db:
            count = db.execute("SELECT count(*) FROM documents").fetchone()[0]
        return {"status": "ok", "documents": count, "search": "SQLite FTS5 + local E5 hybrid"}

    from .documents import router
    from .schema import migrate
    migrate(app)
    from .categories import migrate as migrate_categories, router as categories_router
    migrate_categories(app)
    app.include_router(categories_router)
    from .semantic import Index,router as semantic_router
    app.state.semantic=Index(app)
    from .rerank import Reranker
    app.state.reranker=Reranker()
    app.include_router(semantic_router)
    app.include_router(router)
    from .folders import router as folders_router
    app.include_router(folders_router)
    from .analysis import router as analysis_router
    from .relations import router as relations_router
    app.include_router(analysis_router)
    from .ai_policy import router as policy_router
    app.include_router(policy_router)
    from .automatic import initialize as initialize_automatic, router as automatic_router
    initialize_automatic(app)
    app.include_router(automatic_router)
    app.include_router(relations_router)
    from .web_capture import router as web_router
    app.include_router(web_router)
    from .search import router as search_router
    from .rag import router as rag_router
    app.include_router(search_router)
    app.include_router(rag_router)
    @app.get('/api/overview')
    def overview():
        with connect(app) as db:
            states={r['status']:r['n'] for r in db.execute('SELECT status,count(*) AS n FROM documents GROUP BY status')}
            recent=[dict(r) for r in db.execute("SELECT id,filename,viewed_at FROM documents WHERE viewed_at!='' ORDER BY viewed_at DESC LIMIT 6")]
            folder_states=[dict(r) for r in db.execute('SELECT id,path,status,error FROM folders WHERE enabled=1')]
            ai_states={r['ai_status']:r['n'] for r in db.execute('SELECT ai_status,count(*) AS n FROM documents GROUP BY ai_status')}
        return {'states':states,'recent':recent,'folders':folder_states,'ai_states':ai_states}
    return app


@contextmanager
def connect(app):
    db = sqlite3.connect(app.state.root / "semesterclean.sqlite3", timeout=30)
    db.row_factory = sqlite3.Row
    try:
        db.execute("PRAGMA journal_mode=WAL")
        with db:
            yield db
    finally:
        db.close()
