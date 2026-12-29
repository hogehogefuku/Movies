param(
    [string]$TargetDir = "\\192.168.1.100\app\movies-api",
    [string]$HealthUrl = "http://192.168.1.100/movies/api/actuator/health",
    [switch]$RunTests,
    [switch]$NoWait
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

# サーバー用補助ファイルを同期（本番の application-prod.yml や data/ は絶対に上書きしない）
$helperFiles = @(
    "start-movies-api.bat",
    "restart-movies-service.bat",
    "auto-apply-deploy.bat",
    "install-auto-deploy-task.bat",
    "uninstall-auto-deploy-task.bat",
    "movies-api-service.xml",
    "application-prod.yml.example"
)
foreach ($file in $helperFiles) {
    $src = Join-Path $serverFilesDir $file
    if (Test-Path $src) {
        Copy-Item -Path $src -Destination (Join-Path $normalizedTarget $file) -Force
    }
}

$newJarDest = Join-Path $normalizedTarget "backend-api.new.jar"
$liveJarDest = Join-Path $normalizedTarget "backend-api.jar"
$readyFile = Join-Path $normalizedTarget "deploy.ready"
$doneFile = Join-Path $normalizedTarget "deploy.done"

if (Test-Path $doneFile) {
    Remove-Item -Path $doneFile -Force -ErrorAction SilentlyContinue
}

Write-Host "==> JAR をコピー中: $newJarDest" -ForegroundColor Cyan
Copy-Item -Path $jarFile.FullName -Destination $newJarDest -Force

$replacedDirectly = $false
try {
    Move-Item -Path $newJarDest -Destination $liveJarDest -Force -ErrorAction Stop
    $replacedDirectly = $true
    Write-Host "==> backend-api.jar を直接配置しました: $liveJarDest" -ForegroundColor Green
}
catch {
    Write-Host "==> 稼働中のため backend-api.new.jar として配置しました。" -ForegroundColor Yellow
}

# 自動反映タスク用のトリガーファイルを配置（直接置換できた場合も再起動させるため配置）
Set-Content -Path $readyFile -Value (Get-Date -Format "yyyy-MM-dd HH:mm:ss") -Encoding ASCII
Write-Host "==> 自動再起動トリガー (deploy.ready) を配置しました。" -ForegroundColor Cyan

if (-not $NoWait) {
    Write-Host "==> 192.168.1.100 側の自動反映完了を待機中 (最大 90 秒)..." -ForegroundColor Cyan
    $applied = $false
    $warnedNotPickedUp = $false
    for ($i = 1; $i -le 45; $i++) {
        Start-Sleep -Seconds 2
        if (Test-Path $doneFile) {
            $statusLine = (Get-Content -Path $doneFile -Raw -ErrorAction SilentlyContinue).Trim()
            if ($statusLine -like "ERROR*") {
                throw "サーバー側の自動反映でエラーが発生しました: $statusLine (詳細は deploy-auto.log を確認)"
            }
            Write-Host "==> サーバー側でサービス再起動が完了しました ($statusLine)" -ForegroundColor Green
            $applied = $true
            break
        }
        if ($i -eq 8 -and (Test-Path $readyFile) -and (-not $warnedNotPickedUp)) {
            $warnedNotPickedUp = $true
            Write-Host "    [INFO] まだサーバー側が検知していません。自動反映タスク未登録の場合は" -ForegroundColor Yellow
            Write-Host "           .100 で C:\app\movies-api\install-auto-deploy-task.bat を 1 回だけ管理者実行してください。" -ForegroundColor Yellow
        }
    }

    if ($applied) {
        Write-Host "==> ヘルスチェックを確認中: $HealthUrl" -ForegroundColor Cyan
        $healthy = $false
        for ($h = 1; $h -le 20; $h++) {
            try {
                $resp = Invoke-RestMethod -Uri $HealthUrl -TimeoutSec 3
                if ($resp.status -eq "UP") {
                    $healthy = $true
                    break
                }
            }
            catch {
                # still starting up
            }
            Start-Sleep -Seconds 2
        }
        if ($healthy) {
            Write-Host "==> バックエンド API の起動を確認しました (UP)！" -ForegroundColor Green
        }
        else {
            Write-Host "==> [WARN] ヘルスチェックの応答確認がタイムアウトしました。数秒後にブラウザで確認してください。" -ForegroundColor Yellow
        }
    }
    elseif (-not $replacedDirectly) {
        Write-Host "==> 自動反映タスクが未稼働のため待機を終了しました。" -ForegroundColor Yellow
        Write-Host "    .100 で install-auto-deploy-task.bat（初回のみ）または restart-movies-service.bat を管理者実行してください。" -ForegroundColor Yellow
    }
}

$prodYml = Join-Path $normalizedTarget "application-prod.yml"
if (-not (Test-Path $prodYml)) {
    Write-Host ""
    Write-Host "[初回のみ] $prodYml がまだありません。" -ForegroundColor Yellow
    Write-Host "application-prod.yml.example を application-prod.yml にコピーし、DB のパスワードを設定してください。" -ForegroundColor Yellow
}
