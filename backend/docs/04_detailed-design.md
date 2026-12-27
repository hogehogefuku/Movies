# 04. 詳細設計書

## 1. パッケージ・クラス責務一覧

| パッケージ | クラス | 責務 |
| --- | --- | --- |
| `com.example.backend` | `BackendApiApplication` | Spring Boot 起動エントリ、`CorsProperties` 有効化 |
| `com.example.backend.config` | `TimeConfig` | JVM 既定タイムゾーンを `Asia/Tokyo` に統一し共通 `Clock` Bean を提供 |
| `com.example.backend.config` | `CorsProperties` | `app.cors.allowed-origins` の読み込み・トリム・空/ワイルドカード `*` の起動時拒否 |
| `com.example.backend.config` | `ProblemDetailCorsProcessor` | 未許可オリジン拒否時に `403 application/problem+json`（`code: FORBIDDEN`）を返却 |
| `com.example.backend.config` | `CorsConfig` | `CorsConfigurationSource` / `CorsFilter` / 最優先 `FilterRegistrationBean` 構成 |
| `com.example.backend.entity` | `MovieInfo` | `public.movieinfo` 対応 JPA エンティティ（`movie_mst_id_seq` `allocationSize = 1`） |
| `com.example.backend.entity` | `MovieStats` | `public.movie_stats` 対応 JPA エンティティ（`uid` PK、`keywords` `text` 型） |
| `com.example.backend.repository` | `MovieQueryRepository` / `MovieQueryRepositoryImpl` | `EntityManager` による `LEFT JOIN` 1 クエリ DTO 射影・動的複合検索・安全ソート |
| `com.example.backend.repository` | `MovieInfoRepository` | `JpaRepository<MovieInfo, Long>` + `MovieQueryRepository`、`findByUid` / `existsByUid` |
| `com.example.backend.repository` | `MovieStatsRepository` | `JpaRepository<MovieStats, String>` |
| `com.example.backend.dto` | `MovieResponse` / `MovieSearchCriteria` / `MovieCreateRequest` / `MovieUpdateRequest` / `MovieStatsRequest` / `PageResponse<T>` / `ValidationErrorDetail` | API 入出力・検索条件・ページング・エラー明細 record |
| `com.example.backend.service` | `MovieService` / `MovieStreamService` | 複合検索・CRUD・統計更新・`@Transactional` 境界／UNC→ローカルパス解決・`.mp4`/`.m4v` HTTP `Range` ストリーミング配信 |
| `com.example.backend.controller` | `MovieController` | `/api/v1/movies` 全 8 エンドポイント・引数バリデーション |
| `com.example.backend.exception` | `ResourceNotFoundException` / `InvalidSortException` / `InvalidRangeException` / `ConflictException` / `ProblemDetailFactory` / `GlobalExceptionHandler` | RFC 7807 `ProblemDetail` 統一エラーハンドリング（`500` 詳細非露出） |

---

## 2. 処理シーケンス図

### 2.1 動画一覧・複合検索 (`GET /api/v1/movies`)

```mermaid
sequenceDiagram
    actor Client as Frontend / Client
    participant Cors as CorsFilter (ProblemDetailCorsProcessor)
    participant Ctrl as MovieController
    participant Svc as MovieService
    participant Repo as MovieQueryRepositoryImpl
    participant DB as PostgreSQL 16 (Movies)

    Client->>Cors: GET /api/v1/movies?q=...&minFavoriteLevel=...&sort=...
    alt 未許可オリジン
        Cors-->>Client: 403 Forbidden (application/problem+json, code=FORBIDDEN)
    else 許可オリジン / 同一オリジン
        Cors->>Ctrl: リクエスト委譲
        Ctrl->>Ctrl: @Min / @Max 引数検証 (NG時は 400 VALIDATION_ERROR)
        Ctrl->>Svc: search(criteria, page, size, sort) [@Transactional(readOnly=true)]
        Svc->>Svc: validateRanges(criteria) / parseSort(sort)
        Svc->>Repo: search(criteria, pageable, sortField, direction)
        Repo->>DB: SELECT COUNT(m.id) FROM movieinfo m LEFT JOIN movie_stats s ON s.uid = m.uid WHERE ...
        alt 件数 > 0
            Repo->>DB: SELECT new MovieResponse(...) FROM movieinfo m LEFT JOIN movie_stats s ON s.uid = m.uid WHERE ... ORDER BY ...
        end
        DB-->>Repo: 結果セット (N+1 なし)
        Repo-->>Svc: Page<MovieResponse>
        Svc-->>Ctrl: PageResponse<MovieResponse>
        Ctrl-->>Client: 200 OK (JSON)
    end
```

### 2.2 統計情報更新（UPSERT） / 動画削除

```mermaid
sequenceDiagram
    actor Client as Frontend / Client
    participant Ctrl as MovieController
    participant Svc as MovieService
    participant InfoRepo as MovieInfoRepository
    participant StatsRepo as MovieStatsRepository

    Client->>Ctrl: PUT /api/v1/movies/{uid}/stats
    Ctrl->>Svc: upsertStats(uid, request) [@Transactional]
    Svc->>InfoRepo: findByUid(uid)
    alt 動画未存在
        Svc-->>Client: 404 Not Found (code=RESOURCE_NOT_FOUND)
    else 動画存在
        Svc->>StatsRepo: findById(uid)
        Svc->>StatsRepo: save(新規作成または既存更新)
        Svc-->>Ctrl: MovieResponse (hasStats=true)
        Ctrl-->>Client: 200 OK
    end
```

---

## 3. 業務分岐・`@Transactional` 境界設計

`spring.jpa.open-in-view: false` を設定し、すべてのトランザクション境界を `MovieService` の `public` メソッドに集約している。

| メソッド | `@Transactional` | 主な業務分岐・整合ルール |
| --- | --- | --- |
| `findAll()` | `readOnly = true` | `LEFT JOIN` DTO 射影で全件を 1 クエリ取得（`id DESC`、HTTP gzip 圧縮でフロント初回ロードを高速化） |
| `search(criteria, page, size, sort)` | `readOnly = true` | `minDuration > maxDuration` / `minFavoriteLevel > maxFavoriteLevel` / `createdFrom > createdTo` は `InvalidRangeException`。`sort` はホワイトリスト 7 項目＋`asc`/`desc` 厳密検証（不正値 `InvalidSortException`）。総件数 0 時はデータクエリをスキップ |
| `findById(id)` / `findByUid(uid)` | `readOnly = true` | `LEFT JOIN` DTO 射影で 1 クエリ取得。未存在時 `ResourceNotFoundException` |
| `create(request)` | 読み書き | `uid` 重複時 `ConflictException` (`409`)。`createdate` 未指定時は `Asia/Tokyo` 当日、フラグ/duration 未指定時は `0`、`path` 空白は `null` 正規化 |
| `update(id, request)` | 読み書き | 対象未存在時 `404`。`uid` は不変。既存 `movie_stats` があれば結合して返却 |
| `delete(id)` | 読み書き | 対象未存在時 `404`。紐づく `movie_stats` が存在すれば先に削除してから `movieinfo` を削除 |
| `upsertStats(uid, request)` | 読み書き | 親 `movieinfo` 未存在時 `404`。`movie_stats` 未存在なら新規作成（`accessCount` 未指定時 `0`）、存在時は更新（`accessCount` 未指定時は既存値維持） |
| `incrementAccessCount(uid)` | 読み書き | 親 `movieinfo` 未存在時 `404`。`movie_stats` 未存在なら `accessCount=1, favoriteLevel=0` で作成、存在時は `+1` |

---

## 4. 例外と HTTP ステータス対応表

| 例外 / 発生元 | HTTP Status | `type` | `code` | 備考 |
| --- | --- | --- | --- | --- |
| `ResourceNotFoundException` | `404 Not Found` | `urn:problem-type:resource-not-found` | `RESOURCE_NOT_FOUND` | 対象 `id`/`uid` を `detail` に含める |
| `InvalidSortException` | `400 Bad Request` | `urn:problem-type:invalid-sort` | `INVALID_SORT` | ソート指定不正 |
| `InvalidRangeException` | `400 Bad Request` | `urn:problem-type:invalid-range` | `INVALID_RANGE` | 検索範囲の大小矛盾 |
| `ConflictException` | `409 Conflict` | `urn:problem-type:conflict` | `CONFLICT` | `uid` 重複登録 |
| `UnsupportedMediaFormatException` | `415 Unsupported Media Type` | `urn:problem-type:unsupported-media-format` | `UNSUPPORTED_MEDIA_FORMAT` | `.mp4` / `.m4v` 以外のストリーミング要求 |
| `MethodArgumentNotValidException` / `HandlerMethodValidationException` | `400 Bad Request` | `urn:problem-type:validation-error` | `VALIDATION_ERROR` | `errors[]` に項目名・メッセージを返却 |
| `HttpMessageNotReadableException` / `MethodArgumentTypeMismatchException` | `400 Bad Request` | `urn:problem-type:malformed-request` | `MALFORMED_REQUEST` | JSON / 日付 / 型不正 |
| `ProblemDetailCorsProcessor.rejectRequest` | `403 Forbidden` | `urn:problem-type:forbidden` | `FORBIDDEN` | 未許可 CORS オリジン |
| `HttpRequestMethodNotSupportedException` | `405 Method Not Allowed` | `urn:problem-type:method-not-allowed` | `METHOD_NOT_ALLOWED` | 未対応 HTTP メソッド |
| `Exception`（フォールバック） | `500 Internal Server Error` | `urn:problem-type:internal-server-error` | `INTERNAL_SERVER_ERROR` | 内部詳細・スタックトレース完全非露出 |

---

## 5. 自動テスト・品質ゲート一覧

| テストクラス | 種別 | 件数 | 主な検証対象 |
| --- | --- | --- | --- |
| `MovieServiceTest` | 単体 | 16 | 複合検索・範囲矛盾・ソート全分岐・CRUD・409/404・統計 UPSERT・アクセス `+1`・整合削除 |
| `GlobalExceptionHandlerTest` | 単体 | 10 | 400/404/405/409/500（内部詳細非露出）・`ProblemDetailJacksonMixin` |
| `CorsPropertiesTest` | 単体 | 4 | トリム・空/null・ワイルドカード `*` 拒否 |
| `ProblemDetailCorsProcessorTest` | 単体 | 1 | 403 `application/problem+json` 出力 |
| `MovieApiIntegrationTest` | 結合（Testcontainers） | 4 | `postgres:16-alpine` + テスト専用 DDL + `ddl-auto: validate` E2E CRUD・複合検索・`LEFT JOIN`・エラー系・CORS |

### 品質ゲート達成状況（`-Pdev` / `-Pprod`）
- **Spotless**: 違反 0 件（31 ファイル）
- **Checkstyle (`3.6.0`)**: 違反 0 件
- **Surefire**: 35 / 35 成功
- **JaCoCo**（`Application` / `dto` / `entity` / `config` 除外）: **LINE 100.0% (300/300)**、**BRANCH 94.6% (106/112)**
