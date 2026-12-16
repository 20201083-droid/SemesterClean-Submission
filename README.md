# SemesterClean

**로컬 AI 문서 정리 및 자연어 검색 서비스 · 대학 기말 프로젝트**

흩어진 PC 자료를 한곳에서 찾고, 저장한 문서에 질문하고, 관련 자료를 이어서 탐색합니다. Windows PC에서 FastAPI 백엔드와 웹 화면을 실행하는 실제 로컬 서비스입니다. 파일·SQLite·검색 색인은 PC에 보관하며, 승인한 AI 기능만 외부 Groq API를 사용합니다.

## 주요 기능

- 파일 업로드·사본 보관, SHA-256 중복 확인, PDF·DOCX·PPTX·XLSX·TXT·MD 본문 추출
- PC 폴더 연결, 주기적 추가·수정·이름 변경·삭제 감지, 원본을 보호하는 자료 제거
- 보관함 카드/목록, 필터·정렬, 카테고리 직접 관리, 원본 열기와 메모
- SQLite FTS5 키워드 검색 + 로컬 E5 의미 검색 + 로컬 재순위화
- 최초 외부 전송 승인 후 질문 한 번으로 근거 검색 → Groq 답변 → 인용·출처 확인
- Groq 요약·분류·태그, 별도 승인을 통한 선택적 자동 분석, 수동 카테고리 유지
- 카테고리별 2D 자료 탐색과 실제 태그·폴더·내용 유사성에 기반한 연결 이유

**문서 검색**은 파일을 찾습니다. **내 자료에 질문**은 자료를 근거로 AI 답변을 만듭니다. 키가 없어도 로컬 파일 관리와 검색은 사용할 수 있습니다.

## 화면

비개인 테스트 자료를 사용한 실제 서비스 검증 화면입니다. AI 답변 이미지는 2026-12-09 실제 Groq 검증 당시 기록이며, 이번 제출 정리에서 API를 재호출한 결과는 아닙니다.

![실제 자료의 자연어 검색](docs/images/document-search.png)
![카테고리별 자료 탐색](docs/images/category-exploration.png)
![Groq 답변과 원문 출처](docs/images/grounded-answer.png)

## 기술 및 처리 구조

| 영역 | 기술 |
| --- | --- |
| 화면 | HTML·CSS·JavaScript, Vite, Lucide |
| 백엔드·저장 | Python, FastAPI, SQLite FTS5/WAL |
| 의미 검색 | multilingual-e5-small INT8, ONNX Runtime CPU, 384차원 벡터 |
| 관련성 재검사 | mmarco-mMiniLMv2-L12-H384-v1 로컬 cross-encoder |
| 생성형 AI | Groq API, 기본 모델 `openai/gpt-oss-20b` |
| 비밀 설정 | Windows 현재 사용자 DPAPI 암호화 |

```text
파일/연결 폴더 → 본문 추출 → SQLite·문서 청크(600자, 최대 100자 겹침)
                              ├─ FTS5 + 로컬 임베딩 → 후보 결합(RRF) → 관련성 재검사 → 문서 검색
                              └─ 승인된 AI 질문 → 관련 발췌 → Groq → 근거 ID 검증 → 답변·출처
```

문서 벡터도 SQLite에 저장합니다. 관련 자료 탐색은 TF-IDF 유사성과 실제 메타데이터 근거를 사용합니다. 인용 검증은 허용된 원문과 출처를 확인하지만 AI 답변의 모든 해석이 옳음을 보장하지는 않습니다.

## Windows 설치와 실행

Python 3.13.5에서 검증했습니다. Node.js는 Vite 7이 지원하는 버전(예: 22.12 이상 또는 24 LTS)을 사용합니다.

```powershell
git clone https://github.com/20201083-droid/SemesterClean-Submission.git
cd SemesterClean-Submission
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend/requirements-dev.txt
cd prototype
npm ci
cd ..
# 최초 한 번: 공개 검색 모델 다운로드(인터넷 필요, 개인 문서 전송 없음)
.\.venv\Scripts\python.exe -m backend.semantic --download
.\.venv\Scripts\python.exe -m backend.rerank --download
```

AI를 쓰려면 기존 Groq 키를 다음 도구에 직접 입력합니다. 키를 명령줄 인자·소스코드·GitHub에 넣지 마세요.

```powershell
.\.venv\Scripts\python.exe -m backend.local_settings --set-groq
.\.venv\Scripts\python.exe -m backend.local_settings --status
```

입력은 숨겨지며 `local-data/private/`에 현재 Windows 사용자용 DPAPI 암호문으로 보관됩니다. `.env`는 자동으로 읽지 않습니다. Git 제외 규칙은 키·DB·사용자 파일·모델을 제외합니다. 키 설정 후 백엔드를 실행하고 화면에서 외부 AI 사용을 승인합니다. 자동 분석은 별도 선택 사항입니다.

프로젝트 루트의 **터미널 두 개**에서 각각 실행합니다.

```powershell
# 터미널 1
.\start-backend.ps1
```

```powershell
# 터미널 2
.\start-frontend.ps1
```

접속: [SemesterClean](http://127.0.0.1:5173) · [백엔드 상태](http://127.0.0.1:8000/api/health). 종료는 각 터미널에서 Ctrl+C입니다. 스크립트 실행 정책으로 차단되면 아래 직접 실행 명령을 사용합니다.

```powershell
# 터미널 1: 프로젝트 루트
.\.venv\Scripts\python.exe -m uvicorn backend.app:create_app --factory --host 127.0.0.1 --port 8000
# 터미널 2: 프로젝트 루트에서 cd prototype 후 실행
npm run dev -- --port 5173 --strictPort
```

## 실제 개발 과정

| 단계 | 개발 내용 |
| --- | --- |
| 2026-11-29~11-30 | PRD·SRS, 클릭 가능한 HTML 시제품, 중복 UI와 가독성 개선 |
| 2026-12-04~12-07 | Three.js 조형물·카메라·문서 갤러리 실험 |
| 2026-12-07 | 실제 FastAPI·SQLite·파일 추출·폴더 갱신·AI 분석 구현 |
| 2026-12-08 | E5 의미 검색·RAG·DPAPI 로컬 키 설정 |
| 2026-12-09 | 보관함 통합·카테고리 관리·2D 자료 탐색·한 번 승인 후 질문, 검색 품질·인용 검증·자동 분석 개선 |
| 2026-12-16 | 제출 사본의 개인정보 정제, 최종 코드의 main 병합, 공개 전 검증 |

시각적 3D 탐색을 실제 자료를 더 빨리 찾는 **카테고리·관계 중심 2D 탐색**으로 개선했습니다. 과거 시제품은 `prototype/demo.html`, 3D 실험은 `prototype/experiments/`에 남아 있으며 최종 서비스와 구분됩니다.

이 저장소는 원본 Private 저장소와 독립된 제출 사본입니다. 원래 59개 개발 커밋의 순서·부모 관계·날짜·메시지와 각 단계 코드를 보존하면서 개인 경로·작성자 정보를 정제했습니다. 이에 따라 해시는 변경됐습니다. 커밋을 하나로 합치거나 원본 저장소 기록을 변경하지 않았습니다. 최종 코드는 **main**, 단계별 feature 브랜치도 보존합니다.

## 검증 및 제한

```powershell
.\.venv\Scripts\python.exe -m pytest backend/tests -q
cd prototype
npm test
npm run build
```

테스트 전 검색 모델을 다운로드해야 합니다. 브라우저 테스트용 Chromium은 필요 시 `npx playwright install chromium`으로 설치합니다. Playwright는 별도 임시 DB와 8001·5175 포트를 사용하며, 5173은 기존 실행 서버를 재사용할 수 있습니다. 현재 제출 검증 범위와 결과는 [제출 검증 기록](docs/SUBMISSION_VERIFICATION.md)을 참고하세요. 자동 테스트의 AI 응답 대체 검증과 과거 실제 Groq 호출 기록은 구분합니다.

- OCR·동영상 자막 추출은 지원하지 않습니다. PDF는 텍스트 레이어가 필요합니다.
- URL 수집은 공개 HTTP(S) 페이지 텍스트 대상이며 로그인·JavaScript 전용 페이지는 지원하지 않습니다.
- 폴더 감시는 OS 이벤트 대신 주기적 비교 방식이므로 반영 지연이 있습니다.
- 로컬 사용자용으로 설계됐으며 인터넷 공개 운영용 인증·권한 시스템은 없습니다.
- SQLite·문서 전체는 암호화하지 않습니다. DPAPI 보호 대상은 API 키입니다.
- AI는 외부 통신·사용자 승인·유효한 키가 필요합니다. OpenAI 선택 경로와 대규모 자료 품질은 별도 검증이 필요합니다.

추가 문서: [키 보관](docs/LOCAL_AI_SETTINGS.md) · [의미 검색·RAG](docs/SEMANTIC_RAG.md) · [자동 분석](docs/AUTOMATIC_ANALYSIS_20261209.md)
