"""Explicit opt-in, durable, serial automatic analysis. No automatic consent."""
import json
import uuid
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel
from .app import connect
from .analysis import config, run_analysis
from .ai_policy import status as permission_status, require
from .backup import snapshot

router = APIRouter(prefix='/api/ai/automatic')
VERSION = 1


def initialize(app):
    with connect(app) as db:
        exists = db.execute("SELECT 1 FROM sqlite_master WHERE name='analysis_jobs'").fetchone()
    if not exists:
        snapshot(app.state.root, 'before-automatic-analysis')
    with connect(app) as db:
        db.executescript('''
        BEGIN IMMEDIATE;
        CREATE TABLE IF NOT EXISTS analysis_jobs(
          doc_id TEXT PRIMARY KEY, hash TEXT NOT NULL, revision TEXT NOT NULL,
          state TEXT NOT NULL, error TEXT NOT NULL DEFAULT '');
        CREATE TRIGGER IF NOT EXISTS auto_job_delete AFTER DELETE ON documents BEGIN
          DELETE FROM analysis_jobs WHERE doc_id=old.id;
        END;
        CREATE TRIGGER IF NOT EXISTS auto_job_insert AFTER INSERT ON documents
        WHEN new.status='ready' AND length(trim(new.content))>0
          AND COALESCE((SELECT json_extract(value,'$.enabled') FROM settings WHERE key='auto_analysis'),0)=1
        BEGIN
          INSERT OR REPLACE INTO analysis_jobs VALUES(new.id,new.sha256,
            (SELECT json_extract(value,'$.revision') FROM settings WHERE key='auto_analysis'),'queued','');
          UPDATE documents SET ai_status='queued',ai_error='' WHERE id=new.id;
        END;
        CREATE TRIGGER IF NOT EXISTS auto_job_update AFTER UPDATE OF content,sha256,status ON documents
        WHEN new.status='ready' AND length(trim(new.content))>0
          AND (old.content!=new.content OR old.sha256!=new.sha256 OR old.status!='ready')
          AND COALESCE((SELECT json_extract(value,'$.enabled') FROM settings WHERE key='auto_analysis'),0)=1
        BEGIN
          INSERT OR REPLACE INTO analysis_jobs VALUES(new.id,new.sha256,
            (SELECT json_extract(value,'$.revision') FROM settings WHERE key='auto_analysis'),'queued','');
          UPDATE documents SET ai_status='queued',ai_error='' WHERE id=new.id;
        END;
        COMMIT;
        ''')
        # A saved ready result is checked before resuming, avoiding duplicate calls.
        db.execute("UPDATE analysis_jobs SET state='queued' WHERE state='running'")
        db.execute("UPDATE documents SET ai_status='queued' WHERE ai_status IN ('running','interrupted') AND id IN (SELECT doc_id FROM analysis_jobs WHERE state='queued')")


def status(app):
    cfg = config(app)
    permission = permission_status(app)
    with connect(app) as db:
        row = db.execute("SELECT value FROM settings WHERE key='auto_analysis'").fetchone()
        counts = {r['state']: r['n'] for r in db.execute('SELECT state,count(*) n FROM analysis_jobs GROUP BY state')}
    saved = json.loads(row[0]) if row else {}
    active = bool(saved.get('enabled') and saved.get('version') == VERSION and permission['enabled']
                  and saved.get('provider') == cfg['provider'] and saved.get('model') == cfg['model']
                  and saved.get('permission_revision') == permission['revision'])
    return {'enabled': bool(saved.get('enabled')), 'active': active, 'version': VERSION,
            'revision': saved.get('revision', ''), 'provider': cfg['provider'], 'model': cfg['model'],
            'configured': cfg['configured'], 'counts': counts, 'max_content_chars': 12000}


def require_active(app, revision):
    current = status(app)
    stop = getattr(app.state, 'auto_stop', None)
    if not current['active'] or current['revision'] != revision or (stop is not None and stop.is_set()):
        raise HTTPException(409, '자동 AI 분석 설정이 변경되어 작업을 중단했습니다.')


def cancel_waiting(db):
    db.execute("UPDATE documents SET ai_status='not_requested' WHERE ai_status='queued' AND id IN (SELECT doc_id FROM analysis_jobs WHERE state='queued')")
    db.execute("UPDATE analysis_jobs SET state='cancelled' WHERE state='queued'")


class Setting(BaseModel):
    enabled: bool
    acknowledged_version: int = 0
    provider: str = ''
    model: str = ''
    include_existing: bool = False


@router.get('')
def get_setting(request: Request):
    return status(request.app)


@router.put('')
def set_setting(request: Request, body: Setting):
    app = request.app
    cfg = config(app)
    permission = permission_status(app)
    if body.enabled:
        permission = require(app)
        if body.acknowledged_version != VERSION or body.provider != cfg['provider'] or body.model != cfg['model']:
            raise HTTPException(409, '현재 제공자·모델과 자동 외부 전송 범위를 확인하세요.')
        if not cfg['configured'] or not cfg['model']:
            raise HTTPException(412, '자동 분석을 켜기 전에 AI 키와 모델을 설정하세요.')
    value = {'enabled': body.enabled, 'version': VERSION, 'provider': cfg['provider'], 'model': cfg['model'],
             'permission_revision': permission['revision'], 'revision': str(uuid.uuid4())}
    with connect(app) as db:
        db.execute('BEGIN IMMEDIATE')
        cancel_waiting(db)
        db.execute("INSERT OR REPLACE INTO settings VALUES('auto_analysis',?)", (json.dumps(value),))
        if body.enabled and body.include_existing:
            db.execute("INSERT OR REPLACE INTO analysis_jobs SELECT id,sha256,?,'queued','' FROM documents WHERE status='ready' AND length(trim(content))>0 AND ai_status!='ready'", (value['revision'],))
            db.execute("UPDATE documents SET ai_status='queued',ai_error='' WHERE id IN (SELECT doc_id FROM analysis_jobs WHERE revision=? AND state='queued')", (value['revision'],))
    return status(app)


def once(app):
    current = status(app)
    if not current['active']:
        with connect(app) as db:
            cancel_waiting(db)
        return False
    cfg = config(app)
    if not cfg['configured']:
        return False
    with connect(app) as db:
        db.execute('BEGIN IMMEDIATE')
        job = db.execute("SELECT j.*,d.status,d.sha256,d.ai_status FROM analysis_jobs j LEFT JOIN documents d ON d.id=j.doc_id WHERE j.state='queued' ORDER BY j.rowid LIMIT 1").fetchone()
        if not job:
            return False
        if job['revision'] != current['revision']:
            return False  # Settings changed between observation and claiming.
        if job['status'] != 'ready' or job['hash'] != job['sha256']:
            db.execute("UPDATE analysis_jobs SET state='cancelled' WHERE doc_id=? AND hash=? AND revision=?", (job['doc_id'], job['hash'], job['revision']))
            db.execute("UPDATE documents SET ai_status='not_requested' WHERE id=? AND sha256=? AND ai_status='queued'",(job['doc_id'],job['hash']))
            return True
        if job['ai_status'] == 'ready':
            db.execute("UPDATE analysis_jobs SET state='done' WHERE doc_id=?", (job['doc_id'],))
            return True
        db.execute("UPDATE analysis_jobs SET state='running' WHERE doc_id=?", (job['doc_id'],))
    state, error = 'done', ''
    try:
        require_active(app, job['revision'])
        run_analysis(app, job['doc_id'], auto_revision=job['revision'])
    except HTTPException as exc:
        stopping = getattr(app.state, 'auto_stop', None)
        if exc.status_code == 409 and stopping is not None and stopping.is_set():
            state = 'queued'
        elif exc.status_code == 409 and '다른 AI 분석' in str(exc.detail):
            state = 'queued'
        elif exc.status_code in (403, 404, 409):
            state = 'cancelled'
        else:
            state, error = 'failed', '자동 분석 실패 · 문서 상세에서 재시도하세요.'
    except Exception:
        state, error = 'failed', '자동 분석 실패 · 문서 상세에서 재시도하세요.'
    with connect(app) as db:
        if state == 'cancelled':
            db.execute("UPDATE documents SET ai_status='not_requested' WHERE id=? AND ai_status='queued' AND EXISTS(SELECT 1 FROM analysis_jobs WHERE doc_id=? AND hash=? AND revision=? AND state='running')",(job['doc_id'],job['doc_id'],job['hash'],job['revision']))
        db.execute("UPDATE analysis_jobs SET state=?,error=? WHERE doc_id=? AND hash=? AND revision=? AND state='running'", (state, error, job['doc_id'], job['hash'], job['revision']))
    return state != 'queued'


def monitor(app, stop):
    app.state.auto_stop = stop
    while not stop.is_set():
        try:
            worked = once(app)
        except Exception:
            worked = False
        stop.wait(.5 if worked else 1)
