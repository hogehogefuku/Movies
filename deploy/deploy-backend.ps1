param(
    [string]$TargetDir = "\\192.168.1.100\app\movies-api",
    [switch]$RunTests
)

$ErrorActionPreference = "Stop"

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$backendDir = Join-Path $repoRoot "backend"
$serverFilesDir = Join-Path $PSScriptRoot "server"

$normalizedTarget = $TargetDir.TrimEnd('\', '/')
$parentDir = Split-Path $normalizedTarget -Parent
if (-not (Test-Path $parentDir)) {
    throw "配置先の親フォルダにアクセスできません: $parentDir"
}

$mvnGoal = if ($RunTests) { "clean package -Pprod" } else { "clean package -Pprod -DskipTests" }
Write-Host "==> バックエンド本番 JAR をビルドします ($mvnGoal)" -ForegroundColor Cyan

$dockerBackendPath = $backendDir.Replace('\', '/')
docker run --rm `
    -v "${dockerBackendPath}:/workspace" `
    -v "maven-repo:/root/.m2" `
    -w /workspace `
    maven:3.9-eclipse-temurin-21 `
    sh -c "mvn -B $mvnGoal"

if ($LASTEXITCODE -ne 0) {
    throw "バックエンドのビルドに失敗しました (exit=$LASTEXITCODE)"
}

$jarFile = Get-ChildItem -Path (Join-Path $backendDir "target") -Filter "backend-api-*.jar" |
    Where-Object { $_.Name -notlike "*.original" } |
    Sort-Object LastWriteTime -Descending |
    Select-Object -First 1

if (-not $jarFile) {
    throw "ビルド済みの backend-api-*.jar が見つかりません。"
}

if (-not (Test-Path $normalizedTarget)) {
    New-Item -ItemType Directory -Path $normalizedTarget -Force | Out-Null
}

# サーバー用補助ファイルを同期（本番の application-prod.yml は絶対に上書きしない）
Copy-Item -Path (Join-Path $serverFilesDir "start-movies-api.bat") -Destination (Join-Path $normalizedTarget "start-movies-api.bat") -Force
Copy-Item -Path (Join-Path $serverFilesDir "restart-movies-service.bat") -Destination (Join-Path $normalizedTarget "restart-movies-service.bat") -Force
Copy-Item -Path (Join-Path $serverFilesDir "movies-api-service.xml") -Destination (Join-Path $normalizedTarget "movies-api-service.xml") -Force
Copy-Item -Path (Join-Path $serverFilesDir "application-prod.yml.example") -Destination (Join-Path $normalizedTarget "application-prod.yml.example") -Force

$newJarDest = Join-Path $normalizedTarget "backend-api.new.jar"
$liveJarDest = Join-Path $normalizedTarget "backend-api.jar"

Write-Host "==> JAR をコピー中: $newJarDest" -ForegroundColor Cyan
Copy-Item -Path $jarFile.FullName -Destination $newJarDest -Force

try {
    Move-Item -Path $newJarDest -Destination $liveJarDest -Force -ErrorAction Stop
    Write-Host "==> backend-api.jar を配置しました: $liveJarDest" -ForegroundColor Green
}
catch {
    Write-Host "==> 稼働中の backend-api.jar がロックされているため backend-api.new.jar として配置しました。" -ForegroundColor Yellow
    Write-Host "    192.168.1.100 側で start-movies-api.bat（または Windows サービス）を再起動すると自動で切り替わります。" -ForegroundColor Yellow
}

$prodYml = Join-Path $normalizedTarget "application-prod.yml"
if (-not (Test-Path $prodYml)) {
    Write-Host ""
    Write-Host "[初回のみ] $prodYml がまだありません。" -ForegroundColor Yellow
    Write-Host "application-prod.yml.example を application-prod.yml にコピーし、DB のパスワードを設定してください。" -ForegroundColor Yellow
}
