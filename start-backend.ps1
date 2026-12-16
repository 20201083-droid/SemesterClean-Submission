$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$servicePython = Join-Path $PSScriptRoot '.venv/Scripts/python.exe'
if (-not (Test-Path -LiteralPath $servicePython)) {
  throw '먼저 python -m venv .venv 명령으로 가상환경을 만드세요.'
}
& $servicePython -m uvicorn backend.app:create_app --factory --host 127.0.0.1 --port 8000
if ($LASTEXITCODE -ne 0) { throw "백엔드가 종료 코드 $LASTEXITCODE 로 종료되었습니다." }
