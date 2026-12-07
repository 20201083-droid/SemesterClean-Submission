import sqlite3
from .app import connect


def migrate(app):
    with connect(app) as db:
        if db.execute('PRAGMA user_version').fetchone()[0] < 2:
            if db.execute('SELECT count(*) FROM documents').fetchone()[0]:
                backup_dir = app.state.root / 'backups'
                backup_dir.mkdir(exist_ok=True)
                backup_path = backup_dir / 'before-integration-v2.sqlite3'
                if not backup_path.exists():
                    with sqlite3.connect(backup_path) as backup:
                        db.backup(backup)
            columns = {r['name'] for r in db.execute('PRAGMA table_info(documents)')}
            for name, definition in {
                'source': "TEXT NOT NULL DEFAULT 'upload'", 'source_path': "TEXT NOT NULL DEFAULT ''",
                'summary': "TEXT NOT NULL DEFAULT ''", 'category': "TEXT NOT NULL DEFAULT ''",
                'tags': "TEXT NOT NULL DEFAULT '[]'", 'ai_status': "TEXT NOT NULL DEFAULT 'not_requested'",
                'ai_error': "TEXT NOT NULL DEFAULT ''", 'ai_provider': "TEXT NOT NULL DEFAULT ''",
                'ai_model': "TEXT NOT NULL DEFAULT ''", 'ai_at': "TEXT NOT NULL DEFAULT ''",
                'viewed_at': "TEXT NOT NULL DEFAULT ''", 'source_url': "TEXT NOT NULL DEFAULT ''",
            }.items():
                if name not in columns:
                    db.execute(f'ALTER TABLE documents ADD COLUMN {name} {definition}')
            db.executescript('''
              CREATE TABLE IF NOT EXISTS folders(id TEXT PRIMARY KEY,path TEXT UNIQUE NOT NULL, enabled INTEGER NOT NULL DEFAULT 1,status TEXT NOT NULL DEFAULT '대기',error TEXT NOT NULL DEFAULT '',last_scan TEXT NOT NULL DEFAULT '');
              CREATE TABLE IF NOT EXISTS folder_files(folder_id TEXT,path TEXT,doc_id TEXT,PRIMARY KEY(folder_id,path));
              CREATE TABLE IF NOT EXISTS exclusions(folder_id TEXT,path TEXT,PRIMARY KEY(folder_id,path));
              CREATE TABLE IF NOT EXISTS excluded_hashes(folder_id TEXT,sha256 TEXT,PRIMARY KEY(folder_id,sha256));
              CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
              CREATE TRIGGER IF NOT EXISTS docs_delete AFTER DELETE ON documents BEGIN
                INSERT INTO documents_fts(documents_fts,rowid,filename,content,note) VALUES('delete',old.rowid,old.filename,old.content,old.note);
                DELETE FROM folder_files WHERE doc_id=old.id;
              END;
              PRAGMA user_version=2;
            ''')
        db.execute("UPDATE documents SET ai_status='interrupted',ai_error='이전 분석 중 서버가 종료되었습니다. 다시 실행하세요.' WHERE ai_status='running'")
        db.execute('CREATE TABLE IF NOT EXISTS excluded_hashes(folder_id TEXT,sha256 TEXT,PRIMARY KEY(folder_id,sha256))')
        db.executescript('''
          DROP TRIGGER IF EXISTS docs_update;
          CREATE TRIGGER docs_update AFTER UPDATE OF filename,content,note ON documents BEGIN
            INSERT INTO documents_fts(documents_fts,rowid,filename,content,note) VALUES('delete',old.rowid,old.filename,old.content,old.note);
            INSERT INTO documents_fts(rowid,filename,content,note) VALUES(new.rowid,new.filename,new.content,new.note);
          END;
        ''')
