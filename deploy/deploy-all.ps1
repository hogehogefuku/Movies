param(
    [switch]$BackendOnly,
    [switch]$FrontendOnly,
    [switch]$RunTests,
    [switch]$NoWait
)

$ErrorActionPreference = "Stop"

Write-Host "============================================================" -ForegroundColor Cyan
Write-Host " Media Manager ワンコマンド本番デプロイ (192.168.1.100)" -ForegroundColor Cyan
Write-Host "============================================================" -ForegroundColor Cyan

if (-not $BackendOnly) {
    Write-Host ""
    Write-Host "[1/2] フロントエンドをデプロイします..." -ForegroundColor Cyan
    & (Join-Path $PSScriptRoot "deploy-frontend.ps1")
}

if (-not $FrontendOnly) {
    Write-Host ""
    Write-Host "[2/2] バックエンドをデプロイ＆自動再起動します..." -ForegroundColor Cyan
    $backendParams = @{}
    if ($RunTests) { $backendParams.RunTests = $true }
    if ($NoWait) { $backendParams.NoWait = $true }
    & (Join-Path $PSScriptRoot "deploy-backend.ps1") @backendParams
}

Write-Host ""
Write-Host "============================================================" -ForegroundColor Green
Write-Host " すべてのデプロイが完了しました！ -> http://192.168.1.100/movies/" -ForegroundColor Green
Write-Host "============================================================" -ForegroundColor Green
