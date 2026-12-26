# Movies Manager Frontend (`frontend`)

React 19 + Vite 6 + TypeScript + Tailwind CSS v4 による、`Movies` バックエンド REST API（`http://localhost:8080/api/v1/movies`）向けのフロントエンド Web アプリです。
ホスト PC に Node.js を入れず、**Docker コンテナ内でビルド・テスト・実行まで完結**できます。

---

## 1. 起動・停止コマンド（Docker Compose）

先にバックエンド（`c:\Source\backend`）を起動した状態で、以下を実行してください。

```powershell
cd c:\Source\frontend

# ビルド＆起動（http://localhost:5173 で配信）
docker compose up -d --build

# 停止
docker compose down
```

起動後、ブラウザで **http://localhost:5173** を開くと「Movies Manager」が表示されます。
（※ポート `5173` で動作するため、バックエンド既定の `CORS_ALLOWED_ORIGINS=http://localhost:5173,http://localhost:3000` とそのまま連携します）

---

## 2. 主な機能

* **テーブル表示 ⇄ カード表示切替**（列ヘッダークリックで昇順・降順ソート切替）
* **複合検索・詳細フィルタ**（タイトル/キーワード部分一致、統計有無、お気に入り度 0〜10、アクセス数下限、再生時間範囲、作成日範囲、フラグ）
* **ページング**（20 / 50 / 100 件切替・1 万件超対応）
* **統計情報編集モーダル**（お気に入り度 0〜10、アクセス回数、キーワード UPSERT）
* **ワンクリック アクセス回数 `+1`**
* **動画の新規登録 / 編集 / 削除モーダル**（RFC 7807 バリデーションエラーの項目別表示対応）

---

## 3. 品質検証コマンド（Node 22 コンテナ内実行）

```powershell
cd c:\Source\frontend

# 依存インストール＋型チェック＋ESLint＋単体テスト＋本番ビルド
docker run --rm -v "${PWD}:/app" -w /app node:22-alpine sh -c "npm install && npm run typecheck && npm run lint && npm test && npm run build"
```

### ホットリロード付き開発サーバーをコンテナで動かす場合（任意）

```powershell
cd c:\Source\frontend
docker run --rm -it -p 5173:5173 -v "${PWD}:/app" -w /app node:22-alpine sh -c "npm install && npm run dev"
```
