---
name: spring-boot-backend-builder
description: >-
  Java 21 + Spring Boot 4.2 + PostgreSQL 16 のバックエンド REST API を新規構築、既存 DB から構築、
  または認証（JWT / HttpOnly リフレッシュトークン）・CORS 改修するための標準ワークフロースキル。
  章ごとの停止確認ルール、Windows 社内プロキシ対策、品質ゲート（Spotless / Checkstyle / Testcontainers / JaCoCo）、
  ホスト事前ビルド JAR 方式の Docker 構成、設計書（01〜04）および README 作成を標準化する。
  ユーザーが「Spring Boot でバックエンドを作って」「PostgreSQL の既存 DB から API を作って」
  「JWT・リフレッシュトークン・CORS を追加して」などと依頼したときに使用する。
---

# Spring Boot バックエンド構築標準スキル

Java 21 + Spring Boot 4.2.0 + PostgreSQL 16 のバックエンド REST API を、品質ゲートとドキュメントを揃えながら安全かつ再現性高く構築・改修するための手順書。

## 1. 最重要進行ルール（章ごとの停止・確認）

- 作業は **第1章〜第4章（必要に応じ第5章）** に分割し、**必ず1章ずつ実行してその場で停止する**。
- 各章の完了時は「作成・変更ファイル一覧」と「検証結果（コンパイル・テスト件数・カバレッジ・疎通結果等）」を簡潔に報告し、**「第◯章へ進んでよろしいでしょうか？」とユーザーに確認する**。
- ユーザーから明示的な進行許可を得るまで、次の章のファイル作成・コマンド実行を行わない。

## 2. 着手前の必須確認事項

実装に入る前に、未確定の項目があればユーザーへ確認する（推測で進めない）：

1. **作成場所**: 新規フォルダか、既存フォルダの流用・置換か（作業ディレクトリを確定）。
2. **DB の状態**: 新規 DB 構築か、既存 PostgreSQL DB（コンテナ名・DB名・ユーザー・対象テーブル）の利用か。
   - 既存 DB の場合は `docker exec <container> psql ...` でスキーマ（`\dt`, `\d+`, 件数・NULL統計）のみ確認し、**業務データ・プライバシーに関わる文字列の生値は出力しない**。
3. **認証・CORS の要否**: 最初から JWT＋HttpOnly リフレッシュトークン＋CORS を入れるか、後回しにするか。
4. **機能範囲**: 参照系のみか、CRUD 全部（複合検索・統計更新など含む）か。

## 3. 環境固有の必須ルール（Windows + 社内プロキシ）

- **シェル構文**: Windows PowerShell 5.1 では `&&` / `||` を使わず `;` を使用する。
- **Maven の TLS 証明書エラー対策**:
  - `PKIX path building failed` が発生した場合、**証明書検証の無効化は絶対に行わず**、Windows 信頼済みルート証明書ストアを参照する正規オプションを指定する：
    ```powershell
    $env:MAVEN_OPTS='-Djavax.net.ssl.trustStore=NUL -Djavax.net.ssl.trustStoreType=Windows-ROOT'
    ```
- **Docker ビルド方式**:
  - 社内プロキシ環境ではコンテナ内 Maven ビルド（マルチステージ）が CA 未導入で SSL 失敗するため、**ホスト側で `.\mvnw.cmd package -DskipTests` した実行可能 JAR を `eclipse-temurin:21-jre-jammy`（非 root `appuser`）へコピーする方式**を標準とする。

## 4. 標準ワークフロー（各章で必ず停止・確認）

### 第1章：DB調査（既存時）・設定・設計書（01〜03）作成
1. 既存 DB がある場合はスキーマ・制約・シーケンス・件数を確認する。
2. `pom.xml`（Spotless / Checkstyle / JaCoCo / Testcontainers 設定）、`config/checkstyle/checkstyle.xml` & `suppressions.xml`、`application.yml` / `application-dev.yml` / `application-prod.yml` / `application-test.yml` を作成する。
3. スキーマ管理方針を適用する：
   - **新規 DB**: `src/main/resources/db/migration/V1__*.sql` を作成し `spring.flyway.enabled: true`、`ddl-auto: validate`。
   - **既存 DB（実データ保護）**: `application.yml` で **`spring.flyway.enabled: false`**＋`ddl-auto: validate` とし、テスト専用 DDL を `src/test/resources/db/test-migration/V1__*.sql` に配置して `application-test.yml` のみ Flyway を有効化する。
4. `docs/01_basic-design.md`、`docs/02_db-design.md`、`docs/03_api-design.md` を作成する（Mermaid 図・テーブル定義・エンドポイント仕様・エラー例・`curl` 例）。
5. **停止して報告し、第2章の進行許可を確認する。**

### 第2章：アプリ本体（`src/main`）実装とコンパイル確認
1. `config` / `entity` / `dto` / `repository` / `exception` / `service` / `controller`（認証ありの場合は `security`）を実装する。
   - 実装上の必須規約・落とし穴は [技術スタック・実装規約](./references/tech-stack-and-pitfalls.md) を参照する。
   - 認証・CORS・リフレッシュトークンを含む場合は [認証・CORS標準設計](./references/auth-and-cors-spec.md) を参照する。
2. `.\mvnw.cmd clean test-compile` を実行し、コンパイルエラー 0 件を確認する。
3. **停止して実装クラス一覧とコンパイル結果を報告し、第3章の進行許可を確認する。**

### 第3章：自動テスト作成と品質ゲート検証
1. 単体テストおよび結合テスト（すべて `*Test.java`・`@ActiveProfiles("test")` 付与）を作成する：
   - 単体テスト: Service 層（正常系・境界値・範囲矛盾・不正ソート・404・409・認可拒否）、ExceptionHandler（400/500詳細非露出）、認証あり時は JWT・Cookie・Origin 検証・再利用検知。
   - 結合テスト: MockMvc + Testcontainers (`postgres:16-alpine`) で全エンドポイントの正常系・複合検索・エラー系（RFC 7807 `ProblemDetail`）を網羅。
2. `.\mvnw.cmd spotless:apply` で全ソースを自動整形する。
3. `.\mvnw.cmd verify -Pdev` および `.\mvnw.cmd verify -Pprod` を実行し、以下をすべてエラー・警告ゼロで通過させる：
   - Spotless (`spotless:check`)
   - Checkstyle (`checkstyle:check`: 違反 0 件)
   - Surefire 全テスト成功
   - JaCoCo カバレッジ閾値（**LINE >= 80%、BRANCH >= 70%**、`Application`/`dto`/`entity`/`config` 除外）
4. `target/classes/application.yml` に `"dev"` / `"prod"` が展開されていること、`target/site/jacoco/jacoco.csv` の LINE / BRANCH % を確認する。
5. **停止してテスト件数・プロファイル展開・JaCoCo 結果を報告し、第4章の進行許可を確認する。**

### 第4章：Docker 構築・疎通確認・詳細設計書（04）・`README.md` 完成
1. [Docker・運用・持ち出し規約](./references/docker-and-ops.md) に従い `Dockerfile`、`.dockerignore`、`docker-compose.yml`、`.env.example` を作成・更新する。
   - 既存 PostgreSQL ボリューム（`postgres_data` 等）がある場合はコンテナ名・ボリューム定義を絶対に破壊しない。
2. `docker compose config --quiet` および `docker compose build`（必要に応じて `docker compose up -d`＋`/actuator/health`・一覧 API 疎通確認）を実行する。
3. 最終実装をもとに `docs/04_detailed-design.md`（パッケージ責務・Mermaid シーケンス図・業務分岐・`@Transactional` 境界・例外と HTTP ステータス対応表・テスト一覧）を作成し、`docs/01〜03` のズレを同期する。
4. プロジェクト直下に `README.md`（起動/停止コマンド、社内プロキシ `MAVEN_OPTS` 補足、Swagger UI / `curl` 確認手順、外部 SQL ツール接続情報、コンテナ確認コマンド、品質検証コマンド、設計書リンク）を作成する。
5. 全成果物と検証結果を報告して完了する。

## 5. 詳細リファレンス

- [技術スタック・Spring Boot 4.2 / Checkstyle / Testcontainers 実装規約](./references/tech-stack-and-pitfalls.md)
- [認証（JWT ＋ HttpOnly Refresh Token ＋ CORS）標準設計](./references/auth-and-cors-spec.md)
- [Docker・既存 DB 保護・持ち出しエクスポート規約](./references/docker-and-ops.md)
