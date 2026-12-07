# SemesterClean 실제 문서 서비스 MVP

PDF·DOCX·TXT·MD의 원본 사본을 로컬에 보관하고 실제 본문을 추출하여 SQLite FTS5로 검색합니다. 문서 메모도 DB에 저장합니다. 현재 검색은 **본문 키워드 검색**입니다. Groq·임베딩 의미 검색·실제 문서 추천·PC 폴더 감시·OCR는 아직 구현하지 않았습니다.

## Windows 실행

Python 3.11 이상(검증: Python 3.13.5)과 Node.js가 필요합니다. 프로젝트 루트에서 한 번 설치합니다.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend/requirements-dev.txt
cd prototype
npm ci
cd ..
```

PowerShell 터미널 두 개를 프로젝트 루트에서 열고 각각 실행합니다.

```powershell
# 첫 번째 터미널
.\.venv\Scripts\python.exe -m uvicorn backend.app:create_app --factory --host 127.0.0.1 --port 8000
```

```powershell
# 두 번째 터미널
cd prototype
npm run dev -- --port 5173 --strictPort
```

접속: http://127.0.0.1:5173 / 백엔드 상태: http://127.0.0.1:8000/api/health

같은 명령을 `start-backend.ps1`, `start-frontend.ps1`에도 제공합니다. PowerShell 실행 정책에 막히면 위의 직접 명령을 사용하면 됩니다. 각 터미널에서 Ctrl+C로 종료합니다. 기존 5173 서버가 실행 중이면 중복 실행하지 말고 현재 서버를 이용하거나 직접 종료 후 다시 시작하세요.

## 실제 사용

1. 자료 추가에서 파일 선택 또는 드롭. 지원 형식과 파일당 50MB 제한을 확인합니다.
2. 실제 추출 완료, 본문 없음(OCR 미지원), 암호 해제 필요, 추출 실패를 구분합니다. 실패한 본문을 임의 예시로 대체하지 않습니다.
3. 보관함에서 문서를 선택해 실제 추출 본문을 확인합니다. 메모는 저장 버튼으로 DB에 저장합니다.
4. 검색창에 제목에 없는 본문 단어를 입력합니다. 한국어 3자 이상은 FTS5 trigram으로 검색하며 두 글자 이하 단어는 매개변수화된 LIKE로 검색합니다. 공백으로 나눈 검색어는 AND 조건입니다. 문장 의도·동의어를 이해하는 의미 검색은 아닙니다.
5. 원본 열기/다운로드는 문서 ID에 해당하는 보관 사본을 반환합니다. PDF는 브라우저에서 열고 DOCX·TXT·MD는 다운로드합니다. 다운로드한 파일은 사용자가 연결 프로그램으로 열 수 있습니다. 서버가 파일을 실행하지 않습니다.
6. 서버와 브라우저를 종료 후 재실행해도 동일 DB의 문서·본문·메모·색인을 사용합니다.

같은 바이트의 파일은 SHA-256으로 중복을 감지하고 처음 등록된 문서 ID/파일명/메모를 유지합니다. 내용이 바뀐 파일은 새 문서입니다. 최신 버전으로 자동 교체하지 않습니다. 문자 파일은 UTF-8(BOM 포함), BOM이 있는 UTF-16, CP949 순으로 지원합니다. 지원되지 않는 인코딩·손상 파일은 오류 상태가 됩니다. PDF는 최대 1,000쪽, 본문은 최대 200만 자, DOCX 압축 해제 크기는 최대 100MB로 제한합니다.

## 데이터 위치와 안전성

- 기본 DB: 프로젝트 루트 `local-data/semesterclean.sqlite3` (WAL/SHM 포함).
- 원본 보관소: `local-data/originals/<문서 UUID>.<확장자>`.
- 외부 원본은 이동·수정·삭제하지 않습니다. 다운로드한 파일은 입력 바이트와 동일합니다.
- `SEMESTERCLEAN_DATA_DIR`로 데이터 디렉터리를 지정할 수 있습니다. 변경하면 다른 DB가 열리므로 기존 자료가 자동 이동되는 것은 아닙니다. 로그는 실행 터미널에 표시하며 본문을 요청 로그에 출력하지 않습니다.
- DB·원본·가상환경·QA 산출물은 Git에서 제외합니다. 자료는 암호화하지 않으며 PC 계정 권한으로 보호됩니다. 백업 UI는 아직 없습니다. 백업할 때 서버를 종료하고 데이터 폴더 전체를 복사하세요.
- 기본 바인딩은 127.0.0.1입니다. 외부 Origin의 요청을 거부하고 Vite의 로컬 API 프록시로 연결합니다. 원본은 문서 ID로만 접근하며 임의 파일 경로·실행 파일은 허용하지 않습니다.

## 기존 시제품과 구분

현재 첫 화면은 실제 서비스이며 초기 예시 자료를 섞지 않습니다. 시제품 localStorage 자료를 실제 DB로 자동 이관하지 않습니다. 기존의 화면·모의 업로드·URL·폴더·지도 기능과 3D 기록은 삭제하지 않았습니다.

- 이전 HTML 시제품: http://127.0.0.1:5173/demo.html
- 3D 실험: http://127.0.0.1:5173/experiments/cinematic-3d/
- 3D v2: http://127.0.0.1:5173/experiments/cinematic-3d-v2/

이 주소들의 결과는 모의 데이터입니다. 현재 실제 서비스의 관련 자료·폴더 메뉴는 미구현 안내를 표시합니다. 직접 작성한 메모는 자료 추가 화면에서 MD 파일로 실제 저장할 수 있습니다. URL 수집은 실제 서비스에서 아직 지원하지 않습니다.

## 검증

```powershell
# 프로젝트 루트
.\.venv\Scripts\python.exe -m pytest backend/tests -q
cd prototype
npm run build
npm test
```

백엔드 테스트는 임시 디스크에 실제 한국어 PDF·DOCX(표 포함)·TXT·MD를 생성해 업로드, 본문 검색, SQLite 저장, 원본 바이트 비교, 중복, 메모, 예외, 실제 서버 프로세스 종료·재시작을 검증합니다. Playwright는 기존 시제품 회귀 20개와 별도 실제 서비스 브라우저 흐름을 검사합니다.

브라우저 통합 테스트는 전용 8001/5175 포트를 사용하며 DB는 `prototype/qa-output/real-service-test-data`에 만듭니다. 평소의 `local-data`를 초기화하지 않습니다. 이 두 포트가 사용 중이면 테스트는 실패하며 임의의 서버를 재사용하지 않습니다. 기존 5173 UI 테스트는 `/demo.html`을 대상으로 원래 시제품 동작을 보존합니다.

2026-12-07 검증 결과: 백엔드 7개 통과(14.95초), 전체 Playwright 21개 통과(2.9분), 원본 다운로드 클릭·반응형 검사를 보강한 실제 서비스 테스트 재실행 1개 통과(11.6초), 빌드 성공, `pip check` 성공. 1440×900·1280×720·390×844에서 가로 넘침 없음과 실제 서비스 경로의 JavaScript 오류 0개를 확인했습니다. 캡처는 Git 제외 경로 `prototype/qa/screenshots/real-service/`에 있습니다. 실제 테스트 데이터와 사용자 데이터는 별도 저장소입니다.

FastAPI TestClient의 httpx 변경 예정 안내와 기존 3D 공유 청크의 크기 안내가 있지만 테스트·빌드는 성공했습니다. 실제 문서 서버를 재시작하는 검증과 초기화한 테스트 앱을 다시 만드는 검증을 모두 포함합니다. 파일 처리용 AI 모델이나 외부 LLM을 호출한 결과로 해석하면 안 됩니다.

구현 근거: [FastAPI 파일 업로드](https://fastapi.tiangolo.com/tutorial/request-files/), [SQLite FTS5 trigram](https://www.sqlite.org/fts5.html#the_trigram_tokenizer).
