"""Local, explicit, provider-scoped approval. Never stores keys or document text."""
import json
import uuid
from datetime import datetime, timezone
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel
from typing import Literal
from .app import connect

router = APIRouter(prefix='/api/ai')
VERSION = 1


def status(app):
    from .analysis import config
    provider = config(app)['provider']
    with connect(app) as db:
        row = db.execute("SELECT value FROM settings WHERE key='ai_transmission'").fetchone()
    saved = json.loads(row[0]) if row else {}
    return {'enabled': bool(saved.get('enabled') and saved.get('version') == VERSION and saved.get('provider') == provider),
            'provider': provider, 'approved_provider': saved.get('provider'), 'version': VERSION,
            'revision': saved.get('revision', ''), 'updated_at': saved.get('updated_at', ''),
            'rag_max_documents': 5, 'rag_max_chars_per_document': 600, 'analysis_max_chars': 12000}


def require(app, revision=None):
    current = status(app)
    if not current['enabled']:
        raise HTTPException(403, '먼저 AI 외부 전송 사용을 승인하세요. 승인 없이도 로컬 문서 검색은 사용할 수 있습니다.')
    if revision is not None and current['revision'] != revision:
        raise HTTPException(409, 'AI 전송 설정이 변경되어 이전 요청의 결과를 표시하지 않았습니다. 현재 설정에서 다시 질문하세요.')
    return current


class Permission(BaseModel):
    enabled: bool
    provider: Literal['groq', 'openai'] = 'groq'
    acknowledged_version: int = 0


@router.get('/transmission')
def get_policy(request: Request):
    return status(request.app)


@router.put('/transmission')
def set_policy(request: Request, body: Permission):
    current = status(request.app)
    if body.enabled and (body.acknowledged_version != VERSION or body.provider != current['provider']):
        raise HTTPException(409, '현재 제공자와 외부 전송 안내를 확인한 뒤 승인하세요.')
    value = {'enabled': body.enabled, 'provider': current['provider'], 'version': VERSION,
             'revision': str(uuid.uuid4()), 'updated_at': datetime.now(timezone.utc).isoformat()}
    with connect(request.app) as db:
        db.execute("INSERT OR REPLACE INTO settings VALUES('ai_transmission',?)", (json.dumps(value),))
    return status(request.app)
