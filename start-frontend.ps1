$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot 'prototype')
& npm run dev -- --port 5173 --strictPort
if ($LASTEXITCODE -ne 0) { throw "프론트엔드가 종료 코드 $LASTEXITCODE 로 종료되었습니다." }
