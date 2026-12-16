"""Stable category IDs with an explicit manual override and safe v2 migration."""
import unicodedata
import uuid
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field
from typing import Literal
from .app import connect
from .backup import snapshot
from .documents import find, public

router = APIRouter(prefix='/api')
UNCATEGORIZED = 'uncategorized'


def migrate(app):
    with connect(app) as db:
        if db.execute('PRAGMA user_version').fetchone()[0] >= 3:
            return
    snapshot(app.state.root, 'before-categories-v3')
    with connect(app) as db:
        db.execute('BEGIN IMMEDIATE')
        db.execute('CREATE TABLE categories(id TEXT PRIMARY KEY,name TEXT UNIQUE NOT NULL)')
        names = {'학교', '프로젝트', '창업', '업무', '일상', '미분류'}
        names.update(r[0] for r in db.execute("SELECT DISTINCT category FROM documents WHERE category!=''"))
        for name in sorted(names):
            ident = UNCATEGORIZED if name == '미분류' else str(uuid.uuid5(uuid.NAMESPACE_URL, 'semesterclean:category:' + name))
            db.execute('INSERT INTO categories VALUES(?,?)', (ident, name))
        for name, definition in {
            'category_id': "TEXT NOT NULL DEFAULT 'uncategorized'",
            'category_source': "TEXT NOT NULL DEFAULT 'ai'",
            'ai_category_id': 'TEXT',
            'ai_category': "TEXT NOT NULL DEFAULT ''",
        }.items():
            db.execute(f'ALTER TABLE documents ADD COLUMN {name} {definition}')
        db.execute("UPDATE documents SET category_id=COALESCE((SELECT id FROM categories WHERE name=documents.category),'uncategorized'),ai_category_id=(SELECT id FROM categories WHERE name=documents.category),ai_category=category")
        db.execute('PRAGMA user_version=3')


class Name(BaseModel):
    name: str = Field(min_length=1, max_length=50)


def normalized(name):
    value = unicodedata.normalize('NFC', name).strip()
    if not value or any(ord(c) < 32 for c in value):
        raise HTTPException(422, '카테고리 이름은 1–50자의 읽을 수 있는 글자로 입력하세요.')
    return value


def lookup(db, ident):
    row = db.execute('SELECT * FROM categories WHERE id=?', (ident,)).fetchone()
    if row is None:
        raise HTTPException(404, '카테고리를 찾을 수 없습니다.')
    return dict(row)


@router.get('/categories')
def listing(request: Request):
    with connect(request.app) as db:
        return {'items': [dict(r) for r in db.execute('SELECT c.*,count(d.id) AS count FROM categories c LEFT JOIN documents d ON d.category_id=c.id GROUP BY c.id ORDER BY c.name')]}


@router.post('/categories', status_code=201)
def create(request: Request, body: Name):
    name = normalized(body.name)
    with connect(request.app) as db:
        # BEGIN IMMEDIATE serializes duplicate checks and concurrent management.
        db.execute('BEGIN IMMEDIATE')
        if db.execute('SELECT 1 FROM categories WHERE name=?', (name,)).fetchone():
            raise HTTPException(409, '이미 있는 카테고리 이름입니다.')
        ident = str(uuid.uuid4())
        db.execute('INSERT INTO categories VALUES(?,?)', (ident, name))
    return {'id': ident, 'name': name}


@router.patch('/categories/{ident}')
def rename(request: Request, ident: str, body: Name):
    name = normalized(body.name)
    if ident == UNCATEGORIZED:
        raise HTTPException(409, '미분류는 이름 변경이나 삭제할 수 없습니다.')
    with connect(request.app) as db:
        db.execute('BEGIN IMMEDIATE')
        lookup(db, ident)
        if db.execute('SELECT 1 FROM categories WHERE name=? AND id!=?', (name, ident)).fetchone():
            raise HTTPException(409, '이미 있는 카테고리 이름입니다.')
        db.execute('UPDATE categories SET name=? WHERE id=?', (name, ident))
        db.execute('UPDATE documents SET category=? WHERE category_id=?', (name, ident))
        db.execute('UPDATE documents SET ai_category=? WHERE ai_category_id=?', (name, ident))
    return {'id': ident, 'name': name}


class Removal(BaseModel):
    move_to_id: str = UNCATEGORIZED


@router.delete('/categories/{ident}')
def remove(request: Request, ident: str, body: Removal = Removal()):
    if ident == UNCATEGORIZED or ident == body.move_to_id:
        raise HTTPException(409, '삭제할 수 없는 대상입니다.')
    with connect(request.app) as db:
        db.execute('BEGIN IMMEDIATE')
        lookup(db, ident)
        target = lookup(db, body.move_to_id)
        count = db.execute("UPDATE documents SET category_id=?,category=?,category_source='manual' WHERE category_id=?", (target['id'], '' if target['id'] == UNCATEGORIZED else target['name'], ident)).rowcount
        db.execute("UPDATE documents SET ai_category_id=NULL,ai_category='' WHERE ai_category_id=?", (ident,))
        db.execute('DELETE FROM categories WHERE id=?', (ident,))
    return {'removed': True, 'moved_documents': count, 'move_to_id': target['id']}


class Assignment(BaseModel):
    category_id: str = UNCATEGORIZED
    mode: Literal['manual', 'ai'] = 'manual'


@router.patch('/documents/{ident}/category')
def assign(request: Request, ident: str, body: Assignment):
    find(request.app, ident)
    with connect(request.app) as db:
        db.execute('BEGIN IMMEDIATE')
        doc = db.execute('SELECT * FROM documents WHERE id=?', (ident,)).fetchone()
        if doc is None:
            raise HTTPException(404, '문서를 찾을 수 없습니다.')
        target = lookup(db, (doc['ai_category_id'] or UNCATEGORIZED) if body.mode == 'ai' else body.category_id)
        db.execute('UPDATE documents SET category_id=?,category=?,category_source=? WHERE id=?', (target['id'], '' if target['id'] == UNCATEGORIZED else target['name'], body.mode, ident))
    return public(find(request.app, ident))
