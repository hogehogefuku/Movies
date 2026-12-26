# 01. 基本設計書

## 1. システム概要

本プロジェクト（`backend-api`）は、PostgreSQL 16 の既存データベース **`Movies`** に格納された動画メタ情報（`movieinfo`）および動画統計情報（`movie_stats`）を管理・検索・更新するためのバックエンド REST API である。
フロントエンド（`c:\Source\frontend` に構築予定）と REST API（JSON / CORS）で連携する。

## 2. 技術スタック

| カテゴリ | 採用技術 | バージョン / 備考 |
| --- | --- | --- |
| 言語 | Java | 21（コンテナ内ビルド：`maven:3.9-eclipse-temurin-21` / 実行：`eclipse-temurin:21-jre-jammy`） |
| フレームワーク | Spring Boot | 4.2.0（`spring-boot-starter-webmvc`, `data-jpa`, `validation`, `actuator`, `flyway`） |
| データベース | PostgreSQL | 16（既存コンテナ `backend-postgres` / データベース `"Movies"`） |
| スキーマ管理 | 既存 DB 保護方針 | 実行時は `spring.flyway.enabled: false` ＋ `ddl-auto: validate`、テスト時のみ専用 DDL で Flyway 有効化 |
| API ドキュメント | springdoc-openapi | 3.1.1（`dev` のみ `/swagger-ui.html` 有効、`prod` 無効） |
| 品質ゲート | Spotless / Checkstyle / JaCoCo | Spotless（Google Java Format AOSP）、Checkstyle 3.6.0、JaCoCo（LINE ≥ 80%、BRANCH ≥ 70%） |
| テスト | JUnit 5 / MockMvc / Testcontainers 2.x | `spring-boot-starter-webmvc-test`, `testcontainers-postgresql` (`postgres:16-alpine`) |

## 3. システム構成図

```mermaid
flowchart LR
    Frontend["Frontend (c:\\Source\\frontend)\nhttp://localhost:5173"]
    subgraph Docker["Docker Compose Network"]
        API["Spring Boot API (backend-api)\nJava 21 / Port 8080"]
        DB[("PostgreSQL 16\nMovies DB / Port 5432\n(postgres_data ボリューム保護)")]
    end

    Frontend -- "REST API (JSON / CORS)" --> API
    API -- "JDBC / JPA (ddl-auto: validate)" --> DB
```

## 4. レイヤードアーキテクチャ・設計規約

```mermaid
flowchart TD
    Controller["controller\nMovieController (REST / 引数バリデーション)"]
    Service["service\nMovieService (@Transactional 境界 / 範囲・ソート検証)"]
    Repository["repository\nMovieInfoRepository (カスタム JPQL LEFT JOIN DTO 射影)\nMovieStatsRepository"]
    Entity["entity\nMovieInfo / MovieStats (@OneToOne 不使用)"]
    DTO["dto\nRequest / Response / SearchCondition / PageResponse"]
    Exception["exception\nGlobalExceptionHandler / ProblemDetailFactory"]
    Config["config\nTimeConfig / CorsProperties / CorsConfig"]

    Controller --> Service
    Controller --> DTO
    Service --> Repository
    Service --> DTO
    Repository --> Entity
    Controller -. "例外送出" .-> Exception
    Service -. "例外送出" .-> Exception
    Config -. "CORS / 時刻設定" .-> Controller
    Config -. "Clock 注入" .-> Exception
```

### 主要な設計規約
1. **既存 DB（実データ）保護**:
   - `application.yml` で `spring.flyway.enabled: false` および `spring.jpa.hibernate.ddl-auto: validate` を設定し、既存データを持つ `Movies` DB への意図しない DDL 変更を完全に防止する。
   - テスト環境（`application-test.yml`）のみ `classpath:db/test-migration` で Flyway を有効化し、Testcontainers の空 PostgreSQL 16 に本番と同一スキーマを自動構築して検証する。
2. **N+1 問題回避（1:0..1 `LEFT JOIN`）**:
   - `movieinfo`（主）と `movie_stats`（従）の結合には Entity 間の `@OneToOne` を張らず、カスタムリポジトリの JPQL `SELECT new ...MovieResponse(...) FROM MovieInfo m LEFT JOIN MovieStats s ON s.uid = m.uid` による 1 クエリ DTO 射影を採用する。
3. **既存シーケンス連携**:
   - `movieinfo.id` は既存シーケンス `movie_mst_id_seq`（`INCREMENT BY 1`）を利用するため、JPA 側で `@SequenceGenerator(..., allocationSize = 1)` を明示する。
4. **OSIV 無効化とトランザクション境界**:
   - `spring.jpa.open-in-view: false` とし、`@Transactional` 境界はすべて `MovieService` の `public` メソッドに集約する。
5. **日時・エラー応答・CORS**:
   - JVM / Jackson / JDBC タイムゾーンを `Asia/Tokyo` に統一し、`Clock` Bean 経由で現在日時を取得する。
   - 全エラーを RFC 7807 `ProblemDetail`（`application/problem+json`）に統一し、`500` の内部詳細は露出しない。
   - CORS は `CorsProperties`（ワイルドカード `*` 禁止）＋ `ProblemDetailCorsProcessor`（未許可オリジン `403 ProblemDetail`）を継続採用する。

## 5. 環境・プロファイル切替

| 項目 | `dev`（既定） | `prod` | `test` |
| --- | --- | --- | --- |
| DB 接続先 | `jdbc:postgresql://localhost:5432/Movies`（環境変数上書き可） | 環境変数必須（デフォルトなし） | Testcontainers 動的注入 |
| Flyway | 無効（実 DB 保護） | 無効（実 DB 保護） | 有効（`classpath:db/test-migration`） |
| `ddl-auto` | `validate` | `validate` | `validate` |
| `CORS_ALLOWED_ORIGINS` | 既定 `http://localhost:5173,http://localhost:3000` | 環境変数必須 | `http://localhost:5173` |
| Swagger UI | 有効（`/swagger-ui.html`） | 無効 | 無効 |

## 6. 将来の拡張ポイント

- 認証が必要になった場合は、既存の `CorsProperties`・`ProblemDetailFactory`・`/api/v1/**` 構成を維持したまま、Spring Security + JWT Access Token + HttpOnly Refresh Token（`auth-and-cors-spec.md` 準拠）を追加可能。
