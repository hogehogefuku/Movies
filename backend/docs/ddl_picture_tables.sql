-- 静止画管理テーブル DDL（Movies DB に picture_info / picture_stats を追加）
-- 既存テーブル（movieinfo / movie_stats）には一切影響しません。

CREATE SEQUENCE IF NOT EXISTS public.picture_mst_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

CREATE TABLE IF NOT EXISTS public.picture_info (
    id            BIGINT        NOT NULL DEFAULT nextval('public.picture_mst_id_seq'::regclass),
    uid           VARCHAR(128)  NOT NULL,
    title         VARCHAR(2056) NOT NULL,
    path          VARCHAR(2056) NOT NULL,
    relative_path VARCHAR(2056) NOT NULL,
    cover_image   VARCHAR(2056),
    page_count    INTEGER       NOT NULL DEFAULT 0,
    createdate    DATE,
    CONSTRAINT picture_info_pkey PRIMARY KEY (id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_picture_info_uid ON public.picture_info (uid);

CREATE TABLE IF NOT EXISTS public.picture_stats (
    uid            VARCHAR(128) NOT NULL,
    author         VARCHAR(255),
    access_count   INTEGER      NOT NULL DEFAULT 0,
    favorite_level INTEGER      NOT NULL DEFAULT 0,
    keywords       TEXT,
    start_page     INTEGER      NOT NULL DEFAULT 1,
    end_page       INTEGER,
    CONSTRAINT picture_stats_pkey PRIMARY KEY (uid),
    CONSTRAINT picture_stats_favorite_level_check CHECK (favorite_level >= 0 AND favorite_level <= 5),
    CONSTRAINT picture_stats_start_page_check CHECK (start_page >= 1),
    CONSTRAINT picture_stats_end_page_check CHECK (end_page IS NULL OR end_page >= start_page)
);
