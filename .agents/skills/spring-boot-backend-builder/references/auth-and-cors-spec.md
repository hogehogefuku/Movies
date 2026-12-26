# 認証（JWT ＋ HttpOnly Refresh Token）＆ CORS 標準設計

認証・CORS を組み込む際に適用する標準設計とセキュリティ要件。

## 1. CORS 構成（Spring Security）

- `CorsProperties`（`@ConfigurationProperties(prefix = "app.cors")`、`CORS_ALLOWED_ORIGINS` カンマ区切り）を作成し、`TaskApiApplication` の `@EnableConfigurationProperties` に登録する。
- **ワイルドカード `*` 禁止**: `allowCredentials: true` と安全に併用するため、空指定または `*` を含むオリジンは起動時に `IllegalArgumentException` で拒否する。
- 環境別設定:
  - `application-dev.yml`: `${CORS_ALLOWED_ORIGINS:http://localhost:5173,http://localhost:3000}`
  - `application-prod.yml`: `${CORS_ALLOWED_ORIGINS}`（デフォルト値なし・環境変数必須）
  - `application-test.yml`: `http://localhost:5173`
- 許可設定:
  - `allowedMethods`: `GET, POST, PUT, DELETE, OPTIONS`
  - `allowedHeaders`: `Authorization, Content-Type, Accept`
  - `exposedHeaders`: `Location`
  - `allowCredentials`: `true`
  - `maxAge`: `3600L`
- `SecurityConfig`:
  - `http.cors(Customizer.withDefaults())` ＋ `auth.requestMatchers(CorsUtils::isPreFlightRequest).permitAll()`
  - カスタム `ProblemDetailCorsProcessor`（`DefaultCorsProcessor` 継承）を設定した `CorsFilter` Bean を定義し、`FilterRegistrationBean<CorsFilter>` で `setEnabled(false)` にして Servlet 側の二重実行を防ぐ。これにより未許可オリジン拒否時も `403 application/problem+json`（`code: FORBIDDEN`）を返却する。

## 2. パスワード & Access Token（JWT）

- **パスワード**: `BCryptPasswordEncoder`（ランダムソルト内包・一方向ハッシュ）のみ DB 保存。平文は DB・レスポンス・ログに出力しない。
- **JWT（Nimbus JOSE + JWT / OAuth2 Resource Server）**:
  - HS256、シークレットは UTF-8 で 32 バイト以上必須（`JwtProperties` + `JwtTokenProvider` コンストラクタで二重検証）。
  - `JwtTimestampValidator(Duration.ZERO)` ＋ `JwtIssuerValidator(issuer)` で厳密検証。
  - 有効期限 `JWT_EXPIRATION_SECONDS`: `dev` / `test` 既定 `900` 秒（15分）、`prod` 必須。
  - `JwtAuthenticationEntryPoint` (401) / `JwtAccessDeniedHandler` (403) で Security フィルタ層エラーも `application/problem+json` に統一する。

## 3. リフレッシュトークン（HttpOnly Cookie ＋ DB管理 ＋ ローテーション）

### DB テーブル（`refresh_tokens`）
- `id (UUID PK)`, `user_id (UUID FK ON DELETE CASCADE)`, `token_hash (VARCHAR(64) NOT NULL UNIQUE)`, `expires_at (TIMESTAMPTZ NOT NULL)`, `revoked_at (TIMESTAMPTZ NULL)`, `created_at (TIMESTAMPTZ NOT NULL)`
- インデックス: `user_id`（再利用検知時の全失効用）、`expires_at`（期限切れクリーンアップ用）
- ランダム 32 バイト（Base64URL 無パディング）の平文のみ Cookie へ設定し、DB には `SHA-256` 16進 64 文字ハッシュのみ保存する。

### Cookie 属性・環境変数
- Cookie 名: `refresh_token`、`HttpOnly=true`、`Path=/api/v1/auth`
- `JWT_REFRESH_EXPIRATION_SECONDS`: `dev`/`test` 既定 `604800`（7日）、`prod` 必須
- `REFRESH_COOKIE_SECURE`: `dev`/`test` 既定 `false`、`prod` 既定 `true`
- `REFRESH_COOKIE_SAME_SITE`: 既定 `Lax`（`Lax` / `Strict` / `None` 正規化・検証）

### エンドポイント認可と動作
- `POST /api/v1/auth/register` (`permitAll`): メール小文字正規化、重複 `409`、正常 `201`
- `POST /api/v1/auth/login` (`permitAll`): 未登録・パスワード不一致は同一メッセージで `401`（アカウント列挙防止）。成功時 `200` (`AuthTokenResponse`) ＋ `Set-Cookie: refresh_token`
- `POST /api/v1/auth/refresh` (`permitAll`):
  - `OriginValidator` で `Origin` ヘッダー存在時に `CORS_ALLOWED_ORIGINS` 一致検証（不一致 `403 ProblemDetail`）。
  - 有効時: 旧レコードに `revoked_at` 記録＋新トークン発行＆`Set-Cookie` 上書き（ローテーション）。
  - 未付与・未存在・期限切れ: `InvalidRefreshTokenException` → `GlobalExceptionHandler` が `401 ProblemDetail` ＋ `Max-Age=0` クリア Cookie 返却。
  - **再利用検知**: 既に `revoked_at != null` のトークン再送時は、当該ユーザーの有効トークンを全失効（`revokeAllActiveByUserId`）し `401` ＋ Cookie クリア。**全失効 UPDATE がロールバックされないよう `@Transactional(noRollbackFor = InvalidRefreshTokenException.class)` を必ず指定すること。**
- `POST /api/v1/auth/logout` (`permitAll`): `Origin` 検証後、トークンが存在し未失効なら失効（未付与・既失効でも冪等）、`Max-Age=0` クリア Cookie ＋ `204 No Content`。
- `GET /api/v1/auth/me` (**`authenticated`**): 認証済み JWT の `sub` でユーザー情報を返し（`200`）、DB 不在時は `404`。
  - ※`SecurityConfig` で `/api/v1/auth/**` 一括 `permitAll()` にせず、`POST` の 4 パスのみ明示的に `permitAll()` すること。

### ログセキュリティ
- パスワード、JWT、リフレッシュトークン平文、`Authorization`、`Cookie` / `Set-Cookie`、DB パスワードは一切ログ出力しない。
