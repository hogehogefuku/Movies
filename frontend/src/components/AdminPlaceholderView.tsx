import { ArrowLeft, Database, Film, FolderCog, ListFilter, Settings } from 'lucide-react';

interface AdminPlaceholderViewProps {
  onBackToVideos: () => void;
}

export function AdminPlaceholderView({ onBackToVideos }: AdminPlaceholderViewProps) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-800 text-white">
            <Settings className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">管理者メニュー</h2>
            <p className="text-xs text-slate-500">管理機能は今後こちらに順次追加予定です</p>
          </div>
        </div>

        <button
          type="button"
          onClick={onBackToVideos}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          動画ビューアへ戻る
        </button>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
            <Film className="h-4 w-4 text-indigo-600" />
            動画の新規登録・削除
          </div>
          <p className="mt-1.5 text-xs text-slate-500">
            一般閲覧画面から分離した動画レコードの登録・削除・一括整理機能（準備中）
          </p>
        </div>

        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
            <ListFilter className="h-4 w-4 text-indigo-600" />
            定型検索プリセット管理
          </div>
          <p className="mt-1.5 text-xs text-slate-500">
            検索チップ（女優名・ジャンル等）の追加・並び替え・編集機能（準備中）
          </p>
        </div>

        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
            <FolderCog className="h-4 w-4 text-indigo-600" />
            NAS / サムネイル管理
          </div>
          <p className="mt-1.5 text-xs text-slate-500">
            静止画ルート設定・欠損ファイルチェック・DB 統計確認（準備中）
          </p>
        </div>
      </div>

      <div className="mt-6 flex items-center gap-2 rounded-lg bg-slate-100 px-3.5 py-2.5 text-xs text-slate-600">
        <Database className="h-4 w-4 shrink-0 text-slate-500" />
        現在はプレースホルダー画面です。必要な管理機能から順次実装できます。
      </div>
    </div>
  );
}
