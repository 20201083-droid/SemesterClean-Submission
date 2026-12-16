"""Current-user Windows DPAPI credentials. No plaintext key file or network calls."""
import argparse
import ctypes
import getpass
import os
import sys
import tempfile
import warnings
from pathlib import Path

DEFAULT_DATA = Path(__file__).resolve().parents[1] / 'local-data'
KEY_FILE = Path('private/groq-api-key.dpapi')
READ_ERROR = '로컬 AI 키를 읽지 못했습니다. 같은 Windows 계정에서 키를 다시 등록하고 서버를 재시작하세요.'


def data_root():
    return Path(os.environ.get('SEMESTERCLEAN_DATA_DIR', DEFAULT_DATA)).resolve()


def valid_key(key):
    return isinstance(key, str) and 0 < len(key) <= 8192 and all(33 <= ord(c) <= 126 for c in key)


def _dpapi(raw, decrypt=False):
    if sys.platform != 'win32':
        raise RuntimeError('로컬 키 저장은 Windows에서 지원합니다. 다른 OS에서는 환경 변수를 사용하세요.')

    class Blob(ctypes.Structure):
        _fields_ = [('size', ctypes.c_uint32), ('data', ctypes.c_void_p)]

    crypt = ctypes.WinDLL('crypt32', use_last_error=True)
    kernel = ctypes.WinDLL('kernel32', use_last_error=True)
    fn = crypt.CryptUnprotectData if decrypt else crypt.CryptProtectData
    fn.argtypes = [ctypes.POINTER(Blob), ctypes.c_void_p, ctypes.c_void_p,
                   ctypes.c_void_p, ctypes.c_void_p, ctypes.c_uint32, ctypes.POINTER(Blob)]
    fn.restype = ctypes.c_int
    kernel.LocalFree.argtypes = [ctypes.c_void_p]
    kernel.LocalFree.restype = ctypes.c_void_p
    buffer = ctypes.create_string_buffer(raw)
    source = Blob(len(raw), ctypes.cast(buffer, ctypes.c_void_p))
    output = Blob()
    try:
        # UI_FORBIDDEN; deliberately do not use LOCAL_MACHINE (all-user access).
        if not fn(ctypes.byref(source), None, None, None, None, 1, ctypes.byref(output)):
            raise RuntimeError('Windows 사용자 보안 저장소 작업에 실패했습니다.')
        return ctypes.string_at(output.data, output.size)
    finally:
        ctypes.memset(buffer, 0, len(buffer))
        if output.data:
            ctypes.memset(output.data, 0, output.size)
            kernel.LocalFree(output.data)


def _key_path(root):
    root = Path(root).resolve()
    path = root / KEY_FILE
    if path.is_symlink() or path.parent.is_symlink() or not path.resolve().is_relative_to(root):
        raise ValueError('로컬 설정 경로가 올바르지 않습니다.')
    return path


def save_groq_key(root, key):
    if not valid_key(key):
        raise ValueError('유효한 API 키를 숨김 입력으로 등록하세요. 공백·줄바꿈은 허용하지 않습니다.')
    encrypted = _dpapi(key.encode('ascii'))
    path = _key_path(root)
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, temporary = tempfile.mkstemp(prefix='.groq-', suffix='.dpapi', dir=path.parent)
    try:
        with os.fdopen(fd, 'wb') as stream:
            stream.write(encrypted)
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temporary, path)
    finally:
        Path(temporary).unlink(missing_ok=True)


def load_private_keys(root):
    try:
        path = _key_path(root)
        if not path.exists():
            return {}, ''
        if path.stat().st_size > 16384:
            raise ValueError('size')
        key = _dpapi(path.read_bytes(), decrypt=True).decode('ascii')
        if not valid_key(key):
            raise ValueError('format')
        return {'groq': key}, ''
    except Exception:
        # Never include exception text, ciphertext, or key values in diagnostics.
        return {}, READ_ERROR


def api_key(app, provider):
    variable = provider.upper() + '_API_KEY'
    # Explicit empty environment variables disable credentials, including in tests.
    if variable in os.environ:
        return os.environ[variable].strip()
    return app.state.private_ai_keys.get(provider, '')


def main():
    parser = argparse.ArgumentParser(description='SemesterClean Windows 로컬 비공개 AI 키 설정')
    action = parser.add_mutually_exclusive_group(required=True)
    action.add_argument('--set-groq', action='store_true', help='기존 Groq 키를 숨김 입력으로 저장')
    action.add_argument('--status', action='store_true', help='키 값 없이 저장/등록 여부만 확인')
    args = parser.parse_args()
    if args.set_groq:
        try:
            with warnings.catch_warnings():
                warnings.simplefilter('error', getpass.GetPassWarning)
                key = getpass.getpass('기존 Groq API 키 (화면에 표시되지 않음): ').strip()
            save_groq_key(data_root(), key)
        except (getpass.GetPassWarning, EOFError, KeyboardInterrupt):
            print('입력이 취소되었거나 숨김 입력을 사용할 수 없습니다. 일반 PC 터미널에서 다시 실행하세요.')
            return 1
        except Exception:
            print('키 저장 실패. Windows 계정·폴더 권한과 입력 형식을 확인하세요. 기존 키 파일은 교체하지 않았습니다.')
            return 1
        finally:
            key = None
        print('Groq 키를 Windows 사용자 계정으로 암호화하여 저장했습니다. 백엔드를 재시작하세요.')
        print('설정 화면에서 제공자 Groq와 모델 openai/gpt-oss-20b를 확인하세요.')
        if 'GROQ_API_KEY' in os.environ:
            print('현재 터미널의 GROQ_API_KEY 환경 변수가 저장한 키보다 우선합니다.')
    else:
        keys, error = load_private_keys(data_root())
        print('로컬 Groq 키: ' + ('저장됨 · 복호화 확인' if keys.get('groq') else '미등록 / 읽기 실패' if error else '미등록'))
        print('환경 변수 Groq 키: ' + ('설정됨' if os.environ.get('GROQ_API_KEY', '').strip() else '미설정'))
        if error:
            print(error)
    return 0


if __name__ == '__main__':
    if hasattr(sys.stdout, 'reconfigure'):
        sys.stdout.reconfigure(encoding='utf-8')
    raise SystemExit(main())
