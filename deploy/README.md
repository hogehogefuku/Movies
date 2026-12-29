# 本番サーバー（`192.168.1.100`）への並行稼働・ワンコマンドデプロイ手順

既存の旧アプリ（Tomcat / 古い Java / サムネイル）には一切影響させず、新アプリを **`http://192.168.1.100/movies/`** で並行稼働させる構成です。

## 全体構成

- **フロントエンド**: `\\192.168.1.100\Apache24\htdocs\movies\`（Apache 2.4 で静的配信）
- **バックエンド API**: `\\192.168.1.100\app\movies-api\`（Spring Boot 4.2 / Java 21 / ポート `8081`）
- **API 転送**: Apache の `ProxyPass` で `/movies/api/` → `http://127.0.0.1:8081/api/`
- **DB**: `192.168.1.100` 上の既存 PostgreSQL（`Movies` DB）
- **サムネイル**: 既存の `/thumbnails/` をそのまま共有
- **動画ファイル**: `\\192.168.1.50\Vol1`, `Vol2` を Windows の UNC パスで直接参照

---

## 初回セットアップ（`192.168.1.100` 側で 1 回だけ実施）

### 1. Java 21（ZIP 版）を専用フォルダへ展開
1. Adoptium（https://adoptium.net/）から **Temurin 21 (LTS) - Windows x64 - JRE - `.zip`** をダウンロード
2. `C:\app\java21` に展開（`C:\app\java21\bin\java.exe` が存在する状態）
   - ※インストーラを使わないため、既存の古い Java や Tomcat への影響はゼロです。

### 2. 開発 PC から初回デプロイを実行
開発 PC の PowerShell で以下を実行します：

```powershell
# バックエンド JAR とサーバー用ファイルを \\192.168.1.100\app\movies-api へ配置
.\deploy\deploy-backend.ps1

# フロントエンドを /movies/ 用にビルドして \\192.168.1.100\Apache24\htdocs\movies へ配置
.\deploy\deploy-frontend.ps1
```

### 3. DB 接続設定ファイルを作成（`192.168.1.100` 側）
`app\movies-api\` フォルダ内にある `application-prod.yml.example` を **`application-prod.yml`** にコピーし、PostgreSQL の `username` / `password` を設定して保存します。

### 4. Apache 2.4 の設定を追加して再起動（`192.168.1.100` 側）
1. `Apache24\conf\httpd.conf` で以下 3 行の先頭 `#` が外れていることを確認：
   ```apache
   LoadModule proxy_module modules/mod_proxy.so
   LoadModule proxy_http_module modules/mod_proxy_http.so
   LoadModule headers_module modules/mod_headers.so
   ```
2. `deploy/server/apache-movies.conf` の内容を `httpd.conf` 末尾に追記（または `conf/extra/apache-movies.conf` に置いて `Include`）。
3. Apache サービスを再起動。

### 5. バックエンドを起動して動作確認
1. `192.168.1.100` で `app\movies-api\start-movies-api.bat` を実行。
2. ブラウザで **`http://192.168.1.100/movies/`** にアクセスして動作確認！

### 6. Windows サービス化（黒い画面なしで自動起動・常駐化）

**WinSW（Windows Service Wrapper）** を使うと、`C:\app\movies-api\movies-api-service.xml` だけで Windows サービス登録・自動ログローテーション・自動再起動ができます。

1. すでに `start-movies-api.bat` を起動している場合は `Ctrl + C` で停止する。
2. https://github.com/winsw/winsw/releases から安定版（`v2.12.0` など）の **`WinSW-x64.exe`** をダウンロードし、`C:\app\movies-api\` に置いてファイル名を **`movies-api-service.exe`** に変更する。
3. `.100` サーバーで **管理者として PowerShell** を開き、以下を実行：
   ```powershell
   cd C:\app\movies-api
   .\movies-api-service.exe install
   .\movies-api-service.exe start
   .\movies-api-service.exe status
   ```
4. **【動画ストリーミング用・重要】NAS（`\\192.168.1.50`）へアクセスさせるためのログオン設定**
   - Windows の「サービス（`services.msc`）」を開く
   - **`Movies Manager API`** を右クリック →「プロパティ」→「ログオン」タブ
   - 「アカウント」を選択し、`.100` サーバーに普段ログインしている Windows アカウントとパスワードを設定して OK
   - サービスを再起動（右クリック → 再起動）

> **完全リモート自動反映（おすすめ・初回 1 回だけ `.100` で登録）**
> 1. 開発 PC で一度 `.\deploy\deploy-all.bat` を実行すると、`.100` の `C:\app\movies-api\` に自動反映用スクリプトが配置されます。
> 2. `.100` サーバー上で **`C:\app\movies-api\install-auto-deploy-task.bat`** を **1 回だけ「管理者として実行」**します（Windows タスクスケジューラ `MoviesApiAutoDeploy` が SYSTEM 権限で登録されます）。
> 3. **次回以降は `.100` サーバーに触る必要はありません！** 開発 PC で **`deploy\deploy-all.bat`** をダブルクリック（または `.\deploy\deploy-all.bat` 実行）するだけで、フロント配置・JAR ビルド＆配置・`.100` でのサービス自動再起動・ヘルスチェック確認まで全自動で完了します。
>    - 解除したい場合は `.100` で `uninstall-auto-deploy-task.bat` を管理者実行してください。

---

## 普段の更新（ワンコマンドデプロイ）

- **フロント＋バックエンドまとめて全自動デプロイ（一番カンタン）**：
  ```powershell
  .\deploy\deploy-all.bat
  ```
  （エクスプローラーから `c:\Source\deploy\deploy-all.bat` をダブルクリックでも OK）
- **フロントエンドだけ更新したいとき**：
  ```powershell
  powershell -ExecutionPolicy Bypass -File .\deploy\deploy-frontend.ps1
  ```
- **バックエンドだけ更新したいとき**：
  ```powershell
  powershell -ExecutionPolicy Bypass -File .\deploy\deploy-backend.ps1
  ```
