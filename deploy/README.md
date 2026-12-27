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

> **次回以降のバックエンド更新手順**
> 1. 開発 PC で `.\deploy\deploy-backend.ps1` を実行（稼働中でも自動で `backend-api.new.jar` として配置）
> 2. `.100` サーバーで `C:\app\movies-api\restart-movies-service.bat` を「管理者として実行」（サービス停止 → 新 JAR 差し替え → サービス起動を自動実行）

---

## 普段の更新（ワンコマンドデプロイ）

- **フロントエンドだけ更新したいとき**（一番多いケース・サーバー側操作不要）：
  ```powershell
  .\deploy\deploy-frontend.ps1
  ```
- **バックエンドも更新したいとき**：
  ```powershell
  .\deploy\deploy-backend.ps1
  ```
  配置後、`192.168.1.100` 側で `start-movies-api.bat`（またはサービス）を再起動すると新しい JAR に自動切り替えされます。
