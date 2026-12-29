# 03. API 設計書

## 1. 共通仕様

- **ベースパス**: `/api/v1`
- **データ形式**: `application/json`（エラー時は RFC 7807 `application/problem+json`）
- **文字コード**: UTF-8
- **日付フォーマット**: `createdate` は ISO-8601 日付（`YYYY-MM-DD`）、エラー `timestamp` は `Asia/Tokyo` オフセット付き日時
- **認証**: 初期フェーズではなし（将来拡張可）
- **CORS**: `CORS_ALLOWED_ORIGINS` に登録されたオリジンのみ許可（未許可時は `403 application/problem+json`）

## 2. エンドポイント一覧

| Method | Path | 概要 | 成功ステータス |
| --- | --- | --- | --- |
| `GET` | `/api/v1/movies/all` | 動画全件一括取得（`movieinfo` LEFT JOIN `movie_stats`、フロント初回キャッシュ・即時検索用、gzip 圧縮対応） | `200 OK` |
| `GET` | `/api/v1/movies` | 動画一覧・複合検索（`movieinfo` LEFT JOIN `movie_stats`） | `200 OK` |
| `GET` | `/api/v1/movies/{id}` | 動画詳細取得（主キー `id` 指定） | `200 OK` |
| `GET` | `/api/v1/movies/{id}/stream` | 動画ストリーミング配信（`.mp4` / `.m4v`・HTTP `Range` シーク対応） | `206 Partial Content` |
| `GET` | `/api/v1/movies/{id}/stream-info` | `ffprobe` による最適ストリーミング方式判定（`direct` / `hls-audio-only` / `hls-transcode` / `unsupported`） | `200 OK` |
| `GET` | `/api/v1/movies/{id}/hls/{mode}/{start}/index.m3u8` | HLS プレイリスト配信（`audio`: 映像無劣化コピー＋音声 AAC / `full`: H.264+AAC 変換・iPad Safari / `hls.js` 対応） | `200 OK` |
| `GET` | `/api/v1/movies/{id}/hls/{mode}/{start}/{segment}` | HLS セグメント（`seg_00000.ts` 等）配信 | `200 OK` |
| `GET` | `/api/v1/movies/{id}/transcode` | 動画リアルタイム変換ストリーミング配信（`.wmv` / `.avi` 等・FFmpeg fMP4、`?start=<秒>` シーク対応） | `200 OK` |
| `GET` | `/api/v1/movies/uid/{uid}` | 動画詳細取得（一意キー `uid` 指定） | `200 OK` |
| `POST` | `/api/v1/movies` | 動画新規登録（`movieinfo` 作成） | `201 Created` |
| `PUT` | `/api/v1/movies/{id}` | 動画情報更新（`movieinfo` 更新） | `200 OK` |
| `DELETE` | `/api/v1/movies/{id}` | 動画削除（紐づく `movie_stats` も同一トランザクションで削除） | `204 No Content` |
| `PUT` | `/api/v1/movies/{uid}/stats` | 動画統計情報更新（`movie_stats` UPSERT） | `200 OK` |
| `POST` | `/api/v1/movies/{uid}/access` | 動画アクセス回数インクリメント（`+1`、未作成なら `1` で作成） | `200 OK` |
| `GET` | `/api/v1/pictures/all` | 静止画作品全件一括取得（`picture_info` LEFT JOIN `picture_stats`） | `200 OK` |
| `GET` | `/api/v1/pictures/{id}/pages` | 静止画作品のページ一覧取得（`startPage`〜`endPage`、`?includeAll=true` で全ページ） | `200 OK` |
| `PUT` | `/api/v1/pictures/{uid}/stats` | 静止画統計・範囲設定更新（作者名・お気に入り・キーワード・開始/終了ページ UPSERT） | `200 OK` |
| `POST` | `/api/v1/pictures/{uid}/access` | 静止画アクセス回数インクリメント（`+1`） | `200 OK` |
| `GET` | `/api/v1/pictures/browse` | NAS 静止画フォルダ内のサブフォルダ・画像一覧取得（`?path=` 相対パス） | `200 OK` |
| `GET` | `/api/v1/pictures/file` | NAS 静止画ファイル配信（`?path=`、`?thumb=true` で縮小サムネイル生成） | `200 OK` |
| `GET` | `/api/v1/admin/status` | 管理画面ステータスサマリー取得（DB 件数・サムネイル数・未解凍 ZIP 数・FFmpeg/NAS 状態） | `200 OK` |
| `GET` | `/api/v1/admin/jobs` | 管理バックグラウンドジョブ履歴一覧取得 | `200 OK` |
| `GET` | `/api/v1/admin/jobs/{jobId}` | 管理ジョブ進捗・ログ詳細取得 | `200 OK` |
| `POST` | `/api/v1/admin/jobs/{jobId}/cancel` | 実行中管理ジョブのキャンセル要求 | `200 OK` |
| `POST` | `/api/v1/admin/jobs/pictures-unzip` | 静止画 ZIP 一括解凍＆退避ジョブ開始 | `202 Accepted` |
| `POST` | `/api/v1/admin/jobs/pictures-register` | 静止画 DB 登録・同期ジョブ開始（`days` / `day` / `all` + `prune`） | `202 Accepted` |
| `POST` | `/api/v1/admin/jobs/pictures-unzip-and-register` | 静止画 ZIP 解凍 → DB 登録ワンクリックジョブ開始 | `202 Accepted` |
| `GET` | `/api/v1/admin/thumbnails/diff` | サムネイル整合性チェック（`DiffReport` 相当：不足・ゴミ画像一覧） | `200 OK` |
| `POST` | `/api/v1/admin/thumbnails/delete-orphans` | DB 未登録のゴミサムネイル一括削除 | `200 OK` |
| `POST` | `/api/v1/admin/jobs/movies-cleanup-scan` | 動画 DB 整合性スキャンジョブ開始（`DbCleaner` プレビュー） | `202 Accepted` |
| `POST` | `/api/v1/admin/movies/cleanup-execute` | 直近スキャン結果に基づく不要動画 DB レコード削除実行 | `200 OK` |
| `POST` | `/api/v1/admin/jobs/movies-register` | 動画 DB 登録・更新ジョブ開始（`DbRegister` 相当：`days` / `day` / `all` / `uid` / `unregistered`） | `202 Accepted` |
| `POST` | `/api/v1/admin/jobs/thumbnails-generate` | 3×10 サムネイル自動生成ジョブ開始（`ThumbnailMake` 相当：`missing` / `days` / `day` / `all` / `uid`） | `202 Accepted` |
| `POST` | `/api/v1/admin/jobs/movies-register-and-thumbnails` | 動画 DB 登録 → 不足サムネイル自動生成ワンクリックジョブ開始 | `202 Accepted` |
| `GET` | `/api/v1/search-presets` | 動画検索 TIPS（定型検索プリセット）一覧取得 | `200 OK` |
| `PUT` | `/api/v1/admin/search-presets` | 動画検索 TIPS（定型検索プリセット）一括更新・並び替え保存 | `200 OK` |
| `POST` | `/api/v1/admin/jobs/movies-duplicate-scan` | 重複動画スキャンジョブ開始（`duration-thumbnail` / `thumbnail-all` / `code-title` / `duration-only`） | `202 Accepted` |
| `GET` | `/api/v1/admin/duplicates/latest` | 直近の重複動画スキャン結果（グループ一覧）取得 | `200 OK` |
| `POST` | `/api/v1/admin/duplicates/trash` | 重複動画をボリューム内 `_TRASH` へ退避＋DB・サムネイル削除（残す動画への統計引き継ぎ対応） | `200 OK` |
| `GET` | `/api/v1/admin/thumbnails/failures` | サムネイル生成失敗・自動除外動画一覧取得（`thumbnail_failure` JOIN `movieinfo`） | `200 OK` |
| `DELETE` | `/api/v1/admin/thumbnails/failures/{uid}` | 指定 UID をサムネイル失敗・自動除外リストから解除（再生成対象に戻す） | `204 No Content` |
| `DELETE` | `/api/v1/admin/thumbnails/failures` | サムネイル失敗・自動除外リストを全件クリア | `200 OK` |
| `GET` | `/actuator/health` | ヘルスチェック | `200 OK` |

---

## 3. 共通レスポンスモデル：`MovieResponse`

`movieinfo` に `movie_stats` を `LEFT JOIN` した統合レスポンス（`movie_stats` 未存在時は `accessCount=0`, `favoriteLevel=0`, `keywords=null`, `hasStats=false`）：

```json
{
  "id": 1001,
  "uid": "sample-uid-001",
  "title": "Sample Movie Title",
  "path": "/movies/sample.mp4",
  "createdate": "2026-12-26",
  "uncensoredFlag": 0,
  "mosaicRemovalFlag": 0,
  "duration": 3600,
  "accessCount": 5,
  "favoriteLevel": 4,
  "keywords": "action,favorite",
  "hasStats": true
}
```

---

## 4. 各エンドポイント詳細

### 4.1 一覧・複合検索：`GET /api/v1/movies`

#### クエリパラメータ

| パラメータ | 型 | 必須 | 既定値 | バリデーション / 検索仕様 |
| --- | --- | --- | --- | --- |
| `q` | string | 任意 | なし | `title` または `movie_stats.keywords` に対する大文字小文字無視の部分一致 |
| `uncensoredFlag` | integer | 任意 | なし | 完全一致（`@Min(0)`, `@Max(1)`） |
| `mosaicRemovalFlag` | integer | 任意 | なし | 完全一致（`@Min(0)`, `@Max(1)`） |
| `minDuration` | integer | 任意 | なし | `duration >= minDuration`（`@Min(0)`） |
| `maxDuration` | integer | 任意 | なし | `duration <= maxDuration`（`@Min(0)`）。`minDuration > maxDuration` は `400 INVALID_RANGE` |
| `minFavoriteLevel` | integer | 任意 | なし | `COALESCE(favorite_level, 0) >= minFavoriteLevel`（`@Min(0)`, `@Max(5)`） |
| `maxFavoriteLevel` | integer | 任意 | なし | `COALESCE(favorite_level, 0) <= maxFavoriteLevel`（`@Min(0)`, `@Max(5)`）。`minFavoriteLevel > maxFavoriteLevel` は `400 INVALID_RANGE` |
| `minAccessCount` | integer | 任意 | なし | `COALESCE(access_count, 0) >= minAccessCount`（`@Min(0)`） |
| `createdFrom` | date (`YYYY-MM-DD`) | 任意 | なし | `createdate >= createdFrom` |
| `createdTo` | date (`YYYY-MM-DD`) | 任意 | なし | `createdate <= createdTo`。`createdFrom > createdTo` は `400 INVALID_RANGE` |
| `hasStats` | boolean | 任意 | なし | `true`: `movie_stats` 存在のみ、`false`: `movie_stats` 未存在のみ |
| `page` | integer | 任意 | `0` | `0` 以上（`@Min(0)`） |
| `size` | integer | 任意 | `20` | `1` 〜 `100`（`@Min(1)`, `@Max(100)`） |
| `sort` | string | 任意 | `id,desc` | ホワイトリスト検証。許可フィールド：`id`, `uid`, `title`, `createdate`, `duration`, `accessCount`, `favoriteLevel`、方向：`asc`, `desc`（不正値は `400 INVALID_SORT`） |

#### レスポンス例（`200 OK`）

```json
{
  "content": [
    {
      "id": 1001,
      "uid": "sample-uid-001",
      "title": "Sample Movie Title",
      "path": "/movies/sample.mp4",
      "createdate": "2026-12-26",
      "uncensoredFlag": 0,
      "mosaicRemovalFlag": 0,
      "duration": 3600,
      "accessCount": 5,
      "favoriteLevel": 4,
      "keywords": "action,favorite",
      "hasStats": true
    }
  ],
  "page": 0,
  "size": 20,
  "totalElements": 1,
  "totalPages": 1
}
```

---

### 4.2 詳細取得：`GET /api/v1/movies/{id}` / `GET /api/v1/movies/uid/{uid}`

- `id`: `@Min(1)`
- `uid`: `@NotBlank` `@Size(max = 128)`
- 正常時 `200 OK`（`MovieResponse`）、未存在時 `404 RESOURCE_NOT_FOUND`。

---

### 4.3 新規登録：`POST /api/v1/movies`

#### リクエストボディ（`MovieCreateRequest`）

| フィールド | 型 | 必須 | 制約 |
| --- | --- | --- | --- |
| `uid` | string | 必須 | `@NotBlank`, `@Size(max = 128)`（既存重複時は `409 CONFLICT`） |
| `title` | string | 必須 | `@NotBlank`, `@Size(max = 2056)` |
| `path` | string | 任意 | `@Size(max = 2056)` |
| `createdate` | date | 任意 | 未指定時は `Asia/Tokyo` の当日日付を設定 |
| `uncensoredFlag` | integer | 任意 | `@Min(0)`, `@Max(1)`（未指定時 `0`） |
| `mosaicRemovalFlag` | integer | 任意 | `@Min(0)`, `@Max(1)`（未指定時 `0`） |
| `duration` | integer | 任意 | `@Min(0)`（未指定時 `0`） |

- レスポンス: `201 Created` + `Location: /api/v1/movies/{id}` + `MovieResponse`

---

### 4.4 更新：`PUT /api/v1/movies/{id}`

#### リクエストボディ（`MovieUpdateRequest`）

| フィールド | 型 | 必須 | 制約 |
| --- | --- | --- | --- |
| `title` | string | 必須 | `@NotBlank`, `@Size(max = 2056)` |
| `path` | string | 任意 | `@Size(max = 2056)` |
| `createdate` | date | 任意 | 指定値で更新 |
| `uncensoredFlag` | integer | 必須 | `@NotNull`, `@Min(0)`, `@Max(1)` |
| `mosaicRemovalFlag` | integer | 必須 | `@NotNull`, `@Min(0)`, `@Max(1)` |
| `duration` | integer | 任意 | `@Min(0)` |

- ※ `uid` は `movie_stats` との結合キーのため更新不可（不変識別子）。
- レスポンス: `200 OK` + `MovieResponse`（未存在時 `404 RESOURCE_NOT_FOUND`）

---

### 4.5 削除：`DELETE /api/v1/movies/{id}`

- 対象 `movieinfo` および紐づく `movie_stats` を同一トランザクションで削除。
- レスポンス: `204 No Content`（未存在時 `404 RESOURCE_NOT_FOUND`）

---

### 4.6 統計情報更新（UPSERT）：`PUT /api/v1/movies/{uid}/stats`

#### リクエストボディ（`MovieStatsRequest`）

| フィールド | 型 | 必須 | 制約 |
| --- | --- | --- | --- |
| `accessCount` | integer | 任意 | `@Min(0)`（未指定時は既存値を維持、新規作成時は `0`） |
| `favoriteLevel` | integer | 必須 | `@NotNull`, `@Min(0)`, `@Max(5)`（最大 5 段階） |
| `keywords` | string | 任意 | `@Size(max = 2000)`（空白のみは `null` に正規化） |

- 対象 `uid` の `movieinfo` が未存在時は `404 RESOURCE_NOT_FOUND`。
- レスポンス: `200 OK` + 統合 `MovieResponse`

---

### 4.7 アクセス回数加算：`POST /api/v1/movies/{uid}/access`

- リクエストボディ不要。
- 対象 `uid` の `movieinfo` が未存在時は `404 RESOURCE_NOT_FOUND`。
- `movie_stats` が存在すれば `access_count = access_count + 1`、未存在なら `access_count = 1, favorite_level = 0` で新規作成。
- レスポンス: `200 OK` + 統合 `MovieResponse`

---

## 5. エラーレスポンス仕様（RFC 7807 `ProblemDetail`）

| HTTP Status | `code` | 発生条件 |
| --- | --- | --- |
| `400 Bad Request` | `VALIDATION_ERROR` | ボディまたはクエリ/パス引数のバリデーション違反 |
| `400 Bad Request` | `INVALID_SORT` | `sort` パラメータがホワイトリスト外 |
| `400 Bad Request` | `INVALID_RANGE` | `minDuration > maxDuration`、`minFavoriteLevel > maxFavoriteLevel`、`createdFrom > createdTo` 等の範囲矛盾 |
| `400 Bad Request` | `MALFORMED_REQUEST` | JSON 構文不正・型不一致（日付形式不正含む） |
| `403 Forbidden` | `FORBIDDEN` | 未許可 CORS オリジン |
| `404 Not Found` | `RESOURCE_NOT_FOUND` | 指定された `id` / `uid` の動画が存在しない |
| `405 Method Not Allowed` | `METHOD_NOT_ALLOWED` | 未対応の HTTP メソッド |
| `409 Conflict` | `CONFLICT` | 既に存在する `uid` での新規登録 |
| `415 Unsupported Media Type` | `UNSUPPORTED_MEDIA_FORMAT` | 対応外拡張子へのストリーミング／変換要求 |
| `503 Service Unavailable` | `TRANSCODER_UNAVAILABLE` | FFmpeg 未導入または起動失敗時 |
| `500 Internal Server Error` | `INTERNAL_SERVER_ERROR` | 想定外のサーバーエラー（内部詳細非露出） |

### エラー例（`409 CONFLICT`）

```json
{
  "type": "urn:problem-type:conflict",
  "title": "Conflict",
  "status": 409,
  "detail": "同じ uid の動画が既に存在します。uid=sample-uid-001",
  "instance": "/api/v1/movies",
  "code": "CONFLICT",
  "timestamp": "2026-12-26T16:00:00+09:00"
}
```

---

## 6. `curl` 実行例

```bash
# 複合検索（お気に入り度 3 以上・アクセス数降順・上位 10 件）
curl -s "http://localhost:8080/api/v1/movies?minFavoriteLevel=3&sort=accessCount,desc&page=0&size=10"

# 詳細取得（id 指定）
curl -s http://localhost:8080/api/v1/movies/1

# 詳細取得（uid 指定）
curl -s http://localhost:8080/api/v1/movies/uid/sample-uid-001

# 新規登録
curl -i -X POST http://localhost:8080/api/v1/movies \
  -H "Content-Type: application/json" \
  -d '{"uid":"demo-001","title":"Demo Movie","path":"/movies/demo.mp4","duration":1800}'

# 統計情報更新（お気に入り度・キーワード設定）
curl -s -X PUT http://localhost:8080/api/v1/movies/demo-001/stats \
  -H "Content-Type: application/json" \
  -d '{"favoriteLevel":5,"keywords":"demo,favorite"}'

# アクセス回数 +1
curl -s -X POST http://localhost:8080/api/v1/movies/demo-001/access

# 削除
curl -i -X DELETE http://localhost:8080/api/v1/movies/1
```
