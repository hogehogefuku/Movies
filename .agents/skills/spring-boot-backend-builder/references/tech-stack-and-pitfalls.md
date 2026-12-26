# 技術スタック・実装規約・ハマりどころ集

Java 21 + Spring Boot 4.2.0 + PostgreSQL 16 + Maven で実際に検証済みの規約と API 変更点。

## 1. Spring Boot 4.2 / Jackson 3 / Testcontainers 2.x の重要変更点

| 項目 | 正しい実装（Spring Boot 4.2 / Jackson 3 / TC 2.x） | 避けるべき旧形式 |
| --- | --- | --- |
| Jackson JSON マッパー | `tools.jackson.databind.json.JsonMapper` | `com.fasterxml.jackson.databind.ObjectMapper` |
| Jackson `JsonNode` 文字列取得 | `node.asString()` | `node.asText()` |
| 単体テスト用 `ProblemDetail` シリアライズ | `JsonMapper.builder().addMixIn(ProblemDetail.class, ProblemDetailJacksonMixin.class).build()`（`org.springframework.http.converter.json.ProblemDetailJacksonMixin`） | Mixin なしの素の `JsonMapper`（`code` / `timestamp` がトップレベルに出ない） |
| MockMvc 自動構成アノテーション | `org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc`（`spring-boot-starter-webmvc-test`） | `org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc` |
| Testcontainers PostgreSQL | `org.testcontainers.postgresql.PostgreSQLContainer`（ジェネリクスなし：`new PostgreSQLContainer("postgres:16-alpine")`）＋ `@DynamicPropertySource` で `spring.datasource.url` / `username` / `password` / `driver-class-name` (`org.postgresql.Driver`) を明示登録 | `application-test.yml` の H2 ドライバが残ったまま `@ServiceConnection` のみに頼る構成 |
| JWT の非 URL `iss` クレーム検証 | `decoded.getClaimAsString("iss")` | `decoded.getIssuer()`（`"task-api"` のような非 URL 文字列で `IllegalArgumentException`） |

## 2. Checkstyle (`maven-checkstyle-plugin:3.6.0`) 必須設定

`pom.xml` の `<configuration>` で必ず以下を指定すること：

```xml
<configuration>
  <configLocation>config/checkstyle/checkstyle.xml</configLocation>
  <propertyExpansion>config_loc=${project.basedir}/config/checkstyle</propertyExpansion>
  <inputEncoding>UTF-8</inputEncoding>
  <consoleOutput>true</consoleOutput>
  <failsOnError>true</failsOnError>
  <failOnViolation>true</failOnViolation>
  <violationSeverity>warning</violationSeverity>
  <includeTestSourceDirectory>true</includeTestSourceDirectory>
</configuration>
```

- `<encoding>` は 3.6.0 で不明パラメータ警告になるため使わず **`<inputEncoding>`** を使う。
- `checkstyle.xml` 内の `${config_loc}/suppressions.xml` は Maven では自動設定されないため **`<propertyExpansion>`** が必須。
- コード規約:
  - `private static final Logger LOG = ...`（小文字 `log` は `ConstantName` 違反）
  - テストメソッド名も `camelCase`（アンダースコア入りは `MethodName` 違反）
  - ワイルドカード import 禁止（static import 含む）
  - `suppressions.xml` で `src/test/java` の `LineLength` のみ抑制

## 3. JPA・データアクセス・バリデーション規約

- **OSIV 無効化**: `spring.jpa.open-in-view: false` を設定し、トランザクション境界はすべて Service 層の public メソッドに集約する。
- **既存シーケンス連携**: PostgreSQL の `INCREMENT BY 1` シーケンスを JPA で使う場合は必ず `@SequenceGenerator(name = "...", sequenceName = "...", allocationSize = 1)` を指定する（既定値 50 だと衝突・validate 失敗する）。
- **N+1 回避**: 1:0..1 や一覧検索で別テーブルを結合する場合は、Entity に `@OneToOne` を張らずカスタムリポジトリの JPQL `SELECT new ...Dto(...) FROM EntityA a LEFT JOIN EntityB b ON b.key = a.key` で 1 クエリ射影する。
- **ソート安全性**: クエリパラメータ `sort` は必ずホワイトリスト（`Set<String>`）で検証してから JPQL / `Sort` へマッピングする。
- **クエリ/パス引数バリデーション**: コントローラークラスに `@Validated` を付けず、メソッド引数に `@Min`/`@Max`/`@NotBlank` を直接付与して Spring MVC 標準の `HandlerMethodValidationException` で捕捉し、項目名付きの `400 VALIDATION_ERROR` を返す。
- **RFC 7807 `ProblemDetail` 統一**:
  - `ProblemDetailFactory` で `type`, `title`, `status`, `detail`, `instance`, `code`, `timestamp`（`Asia/Tokyo` の `Clock` 経由）、バリデーション時は `errors` 配列を付与し `Content-Type: application/problem+json` で返却する。
  - `500 Internal Server Error` では内部例外メッセージ・スタックトレースを一切返さず固定文言のみ返す。

## 4. プロファイル・日時・品質ゲート規約

- **ハイブリッド切替**: `src/main/resources/application.yml` に `spring.profiles.active: "@activatedProperties@"` を記述し、`pom.xml` の `<profiles>`（`dev` 既定 / `prod`）で埋め込む。起動時環境変数 `SPRING_PROFILES_ACTIVE` が指定されればそちらが優先される。
- **日時統一**: `TimeConfig` で `@PostConstruct` により `TimeZone.setDefault(TimeZone.getTimeZone("Asia/Tokyo"))` と共通 `Clock` Bean を定義し、テストで固定時刻を注入できるようにする。
- **JaCoCo**: 全テスト `*Test.java` を `maven-surefire-plugin` で単一実行し、`**/*Application.class`, `**/dto/**`, `**/entity/**`, `**/config/**` を除外して **LINE >= 80%, BRANCH >= 70%** を `verify` で強制する。
