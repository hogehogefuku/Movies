# Movies Manager

PostgreSQL（`Movies` DB）の動画ライブラリを閲覧・検索・ストリーミング再生するためのフルスタック Web アプリケーションです。

## ディレクトリ構成

| パス | 内容 |
|---|---|
| `backend/` | Spring Boot 4.2 + Java 21 + PostgreSQL REST API（動画配信 `Range` 対応含む）→ 詳細: [backend/README.md](backend/README.md) |
| `frontend/` | React 19 + Vite 6 + TypeScript + Tailwind CSS v4 SPA → 詳細: [frontend/README.md](frontend/README.md) |
| `deploy/` | 本番サーバー（`192.168.1.100`）向けワンコマンドデプロイスクリプト・Apache / WinSW サービス設定 → 詳細: [deploy/README.md](deploy/README.md) |

---

## ローカル開発環境の起動（Docker）

```powershell
# バックエンド + PostgreSQL（NAS マウント付きで起動する場合）
cd c:\Source\backend
docker compose --env-file .env -f docker-compose.yml -f docker-compose.media.yml up -d

# フロントエンド（http://localhost:5173）
cd c:\Source\frontend
docker compose up -d
```

- フロントエンド: `http://localhost:5173`
- バックエンド API: `http://localhost:8080`

---

## 本番サーバー（`192.168.1.100`）へのデプロイ

本番環境は Apache 2.4 + Windows サービス（WinSW / ポート `8081`）で **`http://192.168.1.100/movies/`** として稼働しています。

### 普段の更新手順（開発 PC の PowerShell から実行）

#### 1. フロントエンドだけ更新するとき（サーバー再起動不要・即反映）
```powershell
cd c:\Source
.\deploy\deploy-frontend.ps1
```
- Docker で `/movies/` 用にビルドし、`\\192.168.1.100\Apache24\htdocs\movies` へ自動同期します。

#### 2. バックエンドを更新するとき
```powershell
cd c:\Source
.\deploy\deploy-backend.ps1
```
1. 本番用 JAR をビルドし、`\\192.168.1.100\app\movies-api\` へ配置します（サービス稼働中の場合は `backend-api.new.jar` として配置されます）。
2. `192.168.1.100` サーバー上で **`C:\app\movies-api\restart-movies-service.bat`** を右クリック → **「管理者として実行」** すると、サービス停止 → 新 JAR 差し替え → サービス起動が自動で行われます。

> **PowerShell でスクリプト実行エラーが出る場合**
> ```powershell
> # 1 回だけ設定して以降そのまま実行できるようにする
> Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
>
> # もしくは都度バイパス実行
> powershell -ExecutionPolicy Bypass -File .\deploy\deploy-frontend.ps1
> ```

---

## 本番サーバーの初回セットアップ・Windows サービス管理

Java 21（`C:\app\java21`）の配置、Apache（`ProxyPass /movies/api/`）、`application-prod.yml`、および WinSW による Windows サービス（`Movies Manager API`）の登録・NAS ログオン設定などの詳細は **[deploy/README.md](deploy/README.md)** を参照してください。
