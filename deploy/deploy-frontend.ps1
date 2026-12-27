param(
    [string]$TargetDir = "\\192.168.1.100\Apache24\htdocs\movies",
    [string]$BasePath = "/movies/",
    [string]$ApiBaseUrl = "/movies",
    [string]$ThumbnailBaseUrl = "/thumbnails",
    [string]$VideoProtocol = "vlc"
)

$ErrorActionPreference = "Stop"

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$frontendDir = Join-Path $repoRoot "frontend"
$distOutName = "dist-deploy"
$distOutDir = Join-Path $frontendDir $distOutName

# Safety guard: prevent accidental mirror onto Apache htdocs root
$normalizedTarget = $TargetDir.TrimEnd('\', '/')
if ($normalizedTarget -match '(?i)\\htdocs$') {
    throw "安全のため htdocs 直下へのミラーデプロイは禁止しています。サブフォルダ（例: \htdocs\movies）を指定してください。"
}

$parentDir = Split-Path $normalizedTarget -Parent
if (-not (Test-Path $parentDir)) {
    throw "配置先の親フォルダにアクセスできません: $parentDir"
}

Write-Host "==> フロントエンド本番ビルドを開始します (BASE=$BasePath, API=$ApiBaseUrl)" -ForegroundColor Cyan

$dockerFrontendPath = $frontendDir.Replace('\', '/')
try {
    docker run --rm `
        -v "${dockerFrontendPath}:/app" `
        -v "/app/node_modules" `
        -w /app `
        -e "VITE_BASE_PATH=$BasePath" `
        -e "VITE_API_BASE_URL=$ApiBaseUrl" `
        -e "VITE_THUMBNAIL_BASE_URL=$ThumbnailBaseUrl" `
        -e "VITE_VIDEO_PROTOCOL=$VideoProtocol" `
        node:22-alpine sh -c "npm ci --silent && npx tsc -b && npx vite build --outDir $distOutName"

    if ($LASTEXITCODE -ne 0) {
        throw "フロントエンドのビルドに失敗しました (exit=$LASTEXITCODE)"
    }

    if (-not (Test-Path $normalizedTarget)) {
        New-Item -ItemType Directory -Path $normalizedTarget -Force | Out-Null
    }

    Write-Host "==> Apache へデプロイ中: $normalizedTarget" -ForegroundColor Cyan
    robocopy $distOutDir $normalizedTarget /MIR /R:2 /W:1 /NFL /NDL /NJH /NJS | Out-Null
    if ($LASTEXITCODE -ge 8) {
        throw "robocopy に失敗しました (exit=$LASTEXITCODE)"
    }

    Write-Host "==> フロントエンドのデプロイが完了しました！" -ForegroundColor Green
    Write-Host "    URL: http://192.168.1.100$BasePath" -ForegroundColor Green
}
finally {
    if (Test-Path $distOutDir) {
        Remove-Item -Recurse -Force $distOutDir
    }
}
