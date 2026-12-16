# Windows 로컬 비공개 Groq 설정

기존 Groq 키를 다시 발급하지 않고 한 번 저장해 사용한다. 키를 채팅·소스·브라우저 설정창에 붙여넣지 않는다. 설정 도구는 외부 API를 호출하지 않는다.

## 한 번만 등록

일반 PowerShell 터미널을 열고 프로젝트 루트에서 실행한다. 기존 백엔드가 실행 중이면 먼저 해당 터미널에서 Ctrl+C로 종료한다.

```powershell
cd C:/path/to/SemesterClean
.\.venv\Scripts\python.exe -m backend.local_settings --set-groq
```

안내가 나오면 **기존 Groq API 키**를 붙여넣고 Enter를 누른다. 입력한 문자는 화면에 표시되지 않으며 명령줄 인자나 명령 히스토리에 키를 넣지 않는다. 숨김 입력이 불가능한 터미널에서는 평문 입력으로 전환하지 않고 중단한다. 이 경우 PC의 일반 터미널에서 다시 실행한다.

다음 명령은 키 값 없이 로컬 저장·복호화 여부와 환경 변수 등록 여부만 표시한다. 유효한 API 키인지 외부에 접속해 검사하는 명령은 아니다.

```powershell
.\.venv\Scripts\python.exe -m backend.local_settings --status
```

## 이후 실행

```powershell
.\start-backend.ps1
```

별도 터미널:

```powershell
.\start-frontend.ps1
```

[SemesterClean](http://127.0.0.1:5173) → 설정에서 키가 “서버에 설정됨”인지 확인하고 제공자 `Groq`, 모델 `openai/gpt-oss-20b`를 확인한다. 기존에 저장된 제공자·모델·문서·메모는 키 등록이 변경하지 않는다. 다른 모델을 원하면 기존 모델 설정을 사용한다.

백엔드를 `python -m uvicorn backend.app:create_app --factory --host 127.0.0.1 --port 8000`으로 직접 실행해도 같은 설정을 자동으로 읽는다. 키 파일은 시작 시 한 번 읽으므로 변경한 뒤 백엔드를 재시작한다. 키가 없어도 기본 파일 관리·키워드/로컬 의미 검색은 동작한다.

## 저장과 우선순위

- 기본 파일: `local-data/private/groq-api-key.dpapi`. `SEMESTERCLEAN_DATA_DIR`를 지정하면 해당 데이터 폴더의 같은 상대 위치를 사용한다. 기본 폴더의 키가 다른 데이터 폴더로 자동 복사되지는 않는다.
- Windows DPAPI의 현재 사용자 범위로 암호화하며 모든 사용자 범위(LOCAL_MACHINE)는 사용하지 않는다. 키 평문 `.env`는 만들거나 읽지 않는다. 별도 암호화 라이브러리 설치는 없다.
- `.gitignore`의 `/local-data/`와 `*.dpapi`가 암호화 키 파일·임시 파일을 제외한다. `.env`/`.env.*`도 기존처럼 제외하며 비밀값이 없는 `.env.example`만 관리한다. 키 파일을 수동으로 강제 추가하거나 공유하지 않는다.
- 런타임에는 복호화된 키를 백엔드 메모리에서만 사용한다. 설정 API·화면·로그에는 키나 암호화 파일 내용을 반환하지 않는다. Python 메모리 전체의 완전 소거를 보장하는 구현은 아니다.
- 명시적인 `GROQ_API_KEY` 환경 변수가 저장한 키보다 우선한다. 빈 문자열로 설정되어 있어도 로컬 키를 사용하지 않는다. 과거 환경 변수가 남아 혼동되면 창을 닫고 새 일반 터미널에서 실행하거나 `Remove-Item Env:GROQ_API_KEY -ErrorAction SilentlyContinue`로 현재 터미널의 재정의를 해제한다.
- OpenAI의 기존 `OPENAI_API_KEY` 방식은 유지한다. 이번 영구 저장 도구의 대상은 Groq다.
- 키가 없거나 손상/다른 계정의 파일이면 AI 설정 필요·안전한 읽기 오류를 표시하고 로컬 검색은 유지한다. 경로/원인 예외에 키를 포함해 출력하지 않는다. 다른 PC·Windows 계정으로 이동하면 **기존 키를 다시 입력**한다. 키 재발급을 요구하지 않는다.
- 동일 Windows 계정에서 실행되는 다른 프로그램까지 막는 별도 보안 경계는 아니다. 이 파일과 일반 백업을 GitHub나 공유 서비스에 올리지 않는다. Windows DPAPI의 계정·프로필 특성은 [Microsoft 문서](https://learn.microsoft.com/en-us/windows/win32/api/dpapi/nf-dpapi-cryptprotectdata)를 따른다.

## 실제 AI 시험과 최초 승인

키 등록은 외부 전송 승인이 아니다. 2026-12-09부터 `AI 사용 활성화`의 최초 승인 방식으로 바뀌었다. 승인 전 로컬 검색은 가능하지만 외부 질문·분석은 서버에서 차단한다. 승인한 제공자는 로컬 SQLite에 유지하고 설정에서 해제할 수 있다. 제공자를 변경하면 다시 승인해야 한다. 문서별 체크박스는 새 질문 UI에서 사용하지 않는다.

개인 문서가 없는 분리된 테스트 저장소에 비개인 TXT/MD를 등록한다. **내 자료에 질문 → 질문하기 → 최초 승인 → 실제 답변/인용**을 확인한다. 추가 질문은 승인 반복 없이 새 RAG 요청을 보낸다. 해제 후 외부 호출 차단·새로고침 상태·근거 없는 질문·키 누락 안내를 검증한다. DPAPI 파일은 그대로 유지하며 새 키 발급이 필요하지 않다. 실제 Groq 성공은 대체 응답 자동 시험과 구분해 [최신 검증](EXPLORATION_AUTO_RAG_20261209.html)에 기록한다.

구현: `backend/local_settings.py`, `backend/app.py`, `backend/analysis.py`, `backend/rag.py`. 테스트: `backend/tests/test_local_settings.py`. 기존 사용자 데이터와 main·Git 히스토리를 초기화하지 않는다.

이전 단계 기록 (2026-12-08 검증): 백엔드 전체 32개 통과(62.61초), 실제 서비스 Playwright 5개 통과(32.5초), `npm run build` 성공. 새 설정 시험 4개는 Windows 실제 암복호화·새 Python 프로세스 복원·환경 변수 우선순위·손상 파일 대체·숨김 입력 실패 시 중단·잘못된 입력 시 기존 키 보존·별도 전송 동의를 검사한다. 외부 응답은 대체 응답으로 검증했다. 실제 키 파일은 아직 미등록이며 Groq 실호출은 수행하지 않았다.
