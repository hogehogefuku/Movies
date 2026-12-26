# Backend REST API (`backend-api` — Movies DB)

Java 21 + Spring Boot 4.2.0 + PostgreSQL 16 による、既存 **`Movies`** データベース（`movieinfo` 主テーブル ＋ `movie_stats` LEFT JOIN）向けのバックエンド REST API です。
ホスト PC に JDK 21 を導入せず、**Docker コンテナ内でビルド・テスト・実行まで完結**できます。

---

## 1. 起動・停止コマンド（Docker Compose）

```powershell
cd c:\Source\backend

# ビルド＆バックグラウンド起動（PostgreSQL 16 + Spring Boot API）
docker compose up -d --build

# 稼働状況の確認
docker compose ps

# API ログ確認
docker compose logs -f api

# 通常停止（DB データボリューム postgres_data は保持されます）
docker compose down
```

> [!WARNING]
> **`docker compose down -v` は `postgres_data` ボリュームを削除し、`Movies` DB の全データが消失します。**
> 停止時は必ず **`docker compose down`** を使用してください。

---

## 2. 動作確認（Swagger UI / `curl.exe`）

`dev` プロファイル起動時は以下から操作・確認できます：

* **Swagger UI**: http://localhost:8080/swagger-ui.html
* **OpenAPI JSON**: http://localhost:8080/v3/api-docs
* **ヘルスチェック**: http://localhost:8080/actuator/health

### `curl.exe` 確認例（PowerShell）

```powershell
# ヘルスチェック
curl.exe -s http://localhost:8080/actuator/health

# 一覧・複合検索（統計ありのみ・お気に入り度降順・上位 5 件）
curl.exe -s "http://localhost:8080/api/v1/movies?hasStats=true&sort=favoriteLevel,desc&page=0&size=5"

# キーワード検索（title / movie_stats.keywords 部分一致）
curl.exe -s "http://localhost:8080/api/v1/movies?q=keyword&page=0&size=10"

# 詳細取得（id 指定 / uid 指定）
curl.exe -s http://localhost:8080/api/v1/movies/1
curl.exe -s http://localhost:8080/api/v1/movies/uid/<uid>

# 統計情報更新（お気に入り度 0〜10・キーワード）
curl.exe -s -X PUT http://localhost:8080/api/v1/movies/<uid>/stats -H "Content-Type: application/json" -d "{\"favoriteLevel\":5,\"keywords\":\"tag1,tag2\"}"

# アクセス回数 +1 インクリメント
curl.exe -s -X POST http://localhost:8080/api/v1/movies/<uid>/access
```

---

## 3. 外部 SQL ツール（DBeaver / pgAdmin 等）接続情報

| 項目 | 値（既定 `.env.example`） |
| --- | --- |
| Host | `localhost` |
| Port | `5432` |
| Database | `Movies` |
| Username | `appuser` |
| Password | `apppass` |

### コンテナ内 `psql` 確認コマンド

```powershell
# テーブル一覧確認
docker exec backend-postgres psql -U appuser -d Movies -c "\dt"

# 件数確認
docker exec backend-postgres psql -U appuser -d Movies -c "SELECT count(*) FROM movieinfo;" -c "SELECT count(*) FROM movie_stats;"
```

---

## 4. 品質検証コマンド（Java 21 コンテナ内実行）

実 DB（`Movies`）には一切触れず、Testcontainers（使い捨て `postgres:16-alpine` ＋ `src/test/resources/db/test-migration/`）で安全に全テスト・Spotless・Checkstyle・JaCoCo を検証できます。

```powershell
cd c:\Source\backend

# 自動フォーマット適用
docker run --rm -v "${PWD}:/workspace" -v maven-repo:/root/.m2 -w /workspace maven:3.9-eclipse-temurin-21 mvn spotless:apply

# dev プロファイル検証（Testcontainers 含む）
docker run --rm -v "${PWD}:/workspace" -v maven-repo:/root/.m2 -v /var/run/docker.sock:/var/run/docker.sock -e TESTCONTAINERS_HOST_OVERRIDE=host.docker.internal --add-host=host.docker.internal:host-gateway -w /workspace maven:3.9-eclipse-temurin-21 mvn clean verify -Pdev

# prod プロファイル検証
docker run --rm -v "${PWD}:/workspace" -v maven-repo:/root/.m2 -v /var/run/docker.sock:/var/run/docker.sock -e TESTCONTAINERS_HOST_OVERRIDE=host.docker.internal --add-host=host.docker.internal:host-gateway -w /workspace maven:3.9-eclipse-temurin-21 mvn clean verify -Pprod
```

> **補足（社内プロキシ環境でホスト Maven を使う場合）**:
> Windows 社内プロキシ環境で `PKIX path building failed` が発生した場合は、証明書検証を無効化せず Windows 信頼済みルート証明書ストアを指定してください：
> ```powershell
> $env:MAVEN_OPTS='-Djavax.net.ssl.trustStore=NUL -Djavax.net.ssl.trustStoreType=Windows-ROOT'
> ```

---

## 5. 設計書一覧

* [01. 基本設計書](./docs/01_basic-design.md)
* [02. データベース設計書](./docs/02_db-design.md)
* [03. API 設計書](./docs/03_api-design.md)
* [04. 詳細設計書](./docs/04_detailed-design.md)
