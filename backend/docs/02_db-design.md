# 02. データベース設計書

## 1. DB 概要・保護方針

- **DBMS**: PostgreSQL 16（コンテナ名 `backend-postgres`、名前付きボリューム `postgres_data`）
- **対象データベース**: `Movies`（`UTF8` / `C.UTF-8`）
- **API 対象テーブル**: `public.movieinfo`（主）、`public.movie_stats`（従・`uid` で `LEFT JOIN` 1:0..1）
  - ※ `Movies` DB 内には他の 7 テーブルも存在するが、本 API では参照・変更を行わない。
- **実データ保護**: 実行環境では `spring.flyway.enabled: false` ＋ `ddl-auto: validate` とし、既存テーブルの DDL・データを保護する。テスト専用の同一スキーマ DDL は `src/test/resources/db/test-migration/V1__create_movie_tables.sql` で管理する。

## 2. ER 図

```mermaid
erDiagram
    movieinfo ||--o| movie_stats : "uid (1:0..1 LEFT JOIN)"
    movieinfo {
        BIGINT id PK "movie_mst_id_seq (INCREMENT BY 1)"
        VARCHAR_128 uid UK "一意キー (idx_movieinfo_uid)"
        VARCHAR_2056 title "タイトル (NOT NULL)"
        VARCHAR_2056 path "ファイルパス (NULL許容)"
        DATE createdate "作成日 (NULL許容)"
        INTEGER uncensored_flag "フラグ (NOT NULL, DEFAULT 0)"
        INTEGER mosaic_removal_flag "フラグ (NOT NULL, DEFAULT 0)"
        INTEGER duration "再生時間・秒 (DEFAULT 0)"
    }
    movie_stats {
        VARCHAR_128 uid PK "movieinfo.uid と論理結合"
        INTEGER access_count "アクセス回数 (NOT NULL, DEFAULT 0)"
        INTEGER favorite_level "お気に入り度 0..10 (NOT NULL, DEFAULT 0)"
        TEXT keywords "キーワード (NULL許容)"
    }
```

## 3. テーブル定義

### 3.1 `public.movieinfo`（調査時件数: 10,576 件）

| カラム名 | データ型 | NULL | デフォルト | 制約・統計・説明 |
| --- | --- | --- | --- | --- |
| `id` | `BIGINT` | NO | `nextval('movie_mst_id_seq'::regclass)` | 主キー（`movieinfo_pkey`）。JPA では `allocationSize = 1` を指定 |
| `uid` | `VARCHAR(128)` | NO | なし | 一意制約（`idx_movieinfo_uid`）。`movie_stats.uid` との結合キー |
| `title` | `VARCHAR(2056)` | NO | なし | 動画タイトル（非 NULL: 10,576 / 10,576） |
| `path` | `VARCHAR(2056)` | YES | なし | 動画パス（非 NULL: 10,576 / 10,576） |
| `createdate` | `DATE` | YES | なし | 作成日（非 NULL: 10,576 / 10,576） |
| `uncensored_flag` | `INTEGER` | NO | `0` | フラグ 1（`0` / `1` 等、非 NULL: 10,576 / 10,576） |
| `mosaic_removal_flag` | `INTEGER` | NO | `0` | フラグ 2（`0` / `1` 等、非 NULL: 10,576 / 10,576） |
| `duration` | `INTEGER` | YES | `0` | 再生時間（非 NULL: 10,576 / 10,576） |

#### インデックス・シーケンス
- `movieinfo_pkey`: `PRIMARY KEY (id)` (BTREE)
- `idx_movieinfo_uid`: `UNIQUE (uid)` (BTREE)
- `public.movie_mst_id_seq`: `BIGINT`, `START 1`, `INCREMENT BY 1`, `CACHE 1`

---

### 3.2 `public.movie_stats`（調査時件数: 1,346 件 / 全件 `movieinfo.uid` と一致）

| カラム名 | データ型 | NULL | デフォルト | 制約・統計・説明 |
| --- | --- | --- | --- | --- |
| `uid` | `VARCHAR(128)` | NO | なし | 主キー（`movie_stats_pkey`）。`movieinfo.uid` に対応（DB 外部キーなし・アプリ側で整合管理） |
| `access_count` | `INTEGER` | NO | `0` | アクセス回数（実績: 0〜48） |
| `favorite_level` | `INTEGER` | NO | `0` | お気に入り度（`CHECK (favorite_level >= 0 AND favorite_level <= 10)`、実績: 0〜5） |
| `keywords` | `TEXT` | YES | なし | キーワード文字列（非 NULL: 234 / 1,346） |

## 4. アプリケーション側の整合性ルール

- `movieinfo` と `movie_stats` 間に DB の外部キー制約は張られていないため、以下を `MovieService` のトランザクション内で保証する：
  - **LEFT JOIN 時の未登録扱い**: `movie_stats` レコードが存在しない動画は、レスポンス上で `accessCount = 0`, `favoriteLevel = 0`, `keywords = null`, `hasStats = false` として返却する。
  - **統計更新 / アクセス回数加算**: 対象 `uid` の `movieinfo` が存在しない場合は `404 RESOURCE_NOT_FOUND` を返す。存在し `movie_stats` が未作成なら新規 INSERT（UPSERT）する。
  - **動画削除**: `DELETE /api/v1/movies/{id}` 時に同一トランザクション内で対応する `movie_stats` レコードも削除し、孤児レコードを防ぐ。
  - **UID 重複防止**: 登録・更新時に既存 `uid` と重複する場合は `409 CONFLICT` を返す。
