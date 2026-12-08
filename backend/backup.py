"""Local SQLite snapshots. Restore only while the service is stopped."""
import argparse
import sqlite3
from datetime import datetime, timezone
from pathlib import Path


def snapshot(root, label):
    root = Path(root)
    target = root / 'backups' / (label + '-' + datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%f') + '.sqlite3')
    target.parent.mkdir(exist_ok=True)
    with sqlite3.connect(root / 'semesterclean.sqlite3') as source, sqlite3.connect(target) as dest:
        source.backup(dest)
        if dest.execute('PRAGMA integrity_check').fetchone()[0] != 'ok':
            raise RuntimeError('백업 무결성 검사 실패')
    return target


def restore(root, backup):
    """Caller must stop the service; SQLite backup also handles existing WAL safely."""
    root, backup = Path(root), Path(backup)
    with sqlite3.connect(f'{backup.resolve().as_uri()}?mode=ro', uri=True) as source:
        if source.execute('PRAGMA integrity_check').fetchone()[0] != 'ok':
            raise ValueError('정상 SQLite 백업이 아닙니다.')
        snapshot(root, 'before-restore')
        with sqlite3.connect(root / 'semesterclean.sqlite3') as dest:
            source.backup(dest)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='서버 종료 후 로컬 DB 백업/복구. 원본 파일과 키는 변경하지 않습니다.')
    parser.add_argument('--data-dir', required=True)
    parser.add_argument('--restore')
    parser.add_argument('--server-stopped', action='store_true')
    args = parser.parse_args()
    if args.restore:
        if not args.server_stopped:
            parser.error('백엔드를 종료한 뒤 --server-stopped를 지정하세요.')
        restore(args.data_dir, args.restore)
        print('DB 복구 완료. 재시작 시 필요한 마이그레이션이 적용됩니다.')
    else:
        print(snapshot(args.data_dir, 'manual'))
