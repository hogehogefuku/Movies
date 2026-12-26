# Docker 構成・既存 DB 保護・別マシン持ち出し規約

## 1. ホスト事前ビルド JAR 方式の `Dockerfile` / `.dockerignore`

社内プロキシ環境でコンテナ内 Maven ダウンロードが失敗するのを防ぐため、ホストでビルド済みの fat JAR を JRE 21 イメージへ載せる構成を標準とする。

### `Dockerfile` テンプレート
```dockerfile
# syntax=docker/dockerfile:1
FROM eclipse-temurin:21-jre-jammy

ENV TZ=Asia/Tokyo \
    JAVA_OPTS="-XX:MaxRAMPercentage=75.0"

RUN groupadd --system appuser \
    && useradd --system --gid appuser --create-home appuser

WORKDIR /app

COPY --chown=appuser:appuser target/<artifact-id>-*.jar /app/app.jar

USER appuser

EXPOSE 8080

ENTRYPOINT ["sh", "-c", "exec java $JAVA_OPTS -jar /app/app.jar"]
```

### `.dockerignore` テンプレート
```text
.git
.gitignore
.gitattributes
.editorconfig
.idea
.vscode
*.iml
.mvn
mvnw
mvnw.cmd
src
config
docs
*.md
.env
.env.*
!.env.example
Dockerfile
docker-compose.yml
.dockerignore
target/*
!target/<artifact-id>-*.jar
target/*.original
```

## 2. `docker-compose.yml` 運用と既存 DB 保護ルール

- 不要な常駐を防ぐため `restart` は設定しない。
- `postgres`（`postgres:16-alpine`）に `pg_isready` ヘルスチェック・名前付きボリューム（`postgres_data`）・`5432:5432` 公開を設定し、`api` は `depends_on: postgres: condition: service_healthy` とする。
- **既存 DB を共有・流用する場合の絶対ルール**:
  - 既存の `postgres` サービス名・`container_name`・`volumes`（`postgres_data`）を変更・削除しない。
  - 通常停止は必ず `docker compose down` とし、データ消失を招く `docker compose down -v` を無断実行しない（README にも注意喚起を明記する）。
  - `.env` / `.env.local` / `.env.prod` は `.gitignore` で除外し、テンプレート `.env.example` のみをリポジトリ管理する。

## 3. 別マシン持ち出し用の最小エクスポート手順

`target/`（ビルド済み JAR 等）や `.git/` を含めると数十 MB になるため、別マシンへ持ち出す際は以下を除外して別フォルダ＋ZIP へ抽出する（通常 100 KB 未満になる）：

- 除外: `target/`, `.git/`, `.env`, `.env.local`, `.env.prod`
- 含有: `src/**`, `pom.xml`, `mvnw`, `mvnw.cmd`, `.mvn/wrapper/maven-wrapper.properties`, `config/**`, `docs/**`, `Dockerfile`, `docker-compose.yml`, `.dockerignore`, `.env.example`, `.editorconfig`, `.gitignore`, `.gitattributes`, `README.md`
- PowerShell で ZIP 化する際はドットファイル漏れを防ぐため `[System.IO.Compression.ZipFile]::CreateFromDirectory($dst, $zip)` を使用する。
