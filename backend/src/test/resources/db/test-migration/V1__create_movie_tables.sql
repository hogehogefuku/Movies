-- テスト専用 DDL（既存 Movies DB の movieinfo / movie_stats / movie_mst_id_seq と同一スキーマ）
CREATE SEQUENCE public.movie_mst_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

CREATE TABLE public.movieinfo (
    uid                 VARCHAR(128)  NOT NULL,
    title               VARCHAR(2056) NOT NULL,
    path                VARCHAR(2056),
    createdate          DATE,
    id                  BIGINT        NOT NULL DEFAULT nextval('public.movie_mst_id_seq'::regclass),
    uncensored_flag     INTEGER       NOT NULL DEFAULT 0,
    mosaic_removal_flag INTEGER       NOT NULL DEFAULT 0,
    duration            INTEGER                DEFAULT 0,
    CONSTRAINT movieinfo_pkey PRIMARY KEY (id)
);

CREATE UNIQUE INDEX idx_movieinfo_uid ON public.movieinfo (uid);

CREATE TABLE public.movie_stats (
    uid            VARCHAR(128) NOT NULL,
    access_count   INTEGER      NOT NULL DEFAULT 0,
    favorite_level INTEGER      NOT NULL DEFAULT 0,
    keywords       TEXT,
    CONSTRAINT movie_stats_pkey PRIMARY KEY (uid),
    CONSTRAINT movie_stats_favorite_level_check CHECK (favorite_level >= 0 AND favorite_level <= 10)
);
