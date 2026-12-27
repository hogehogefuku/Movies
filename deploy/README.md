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

> **常駐化（任意）**: 動作確認後、NSSM（https://nssm.cc/）等で `start-movies-api.bat`（または `java.exe`）を Windows サービスとして登録すれば、PC 再起動時も自動で立ち上がります。
> ※Windows サービスとして動かす場合、NAS（`\\192.168.1.50`）へアクセスできるよう、サービスの「ログオン」タブを普段お使いの Windows ユーザーアカウントに設定してください。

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
