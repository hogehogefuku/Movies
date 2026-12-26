import { X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type {
  Movie,
  MovieCreateRequest,
  MovieUpdateRequest,
  ValidationErrorDetail,
} from '../types/movie';

interface MovieFormModalProps {
  movie: Movie | null;
  saving: boolean;
  errorMessage: string | null;
  fieldErrors: ValidationErrorDetail[];
  onClose: () => void;
  onCreate: (payload: MovieCreateRequest) => Promise<void>;
  onUpdate: (id: number, payload: MovieUpdateRequest) => Promise<void>;
}

export function MovieFormModal({
  movie,
  saving,
  errorMessage,
  fieldErrors,
  onClose,
  onCreate,
  onUpdate,
}: MovieFormModalProps) {
  const isEdit = movie !== null;
  const [uid, setUid] = useState(movie?.uid ?? '');
  const [title, setTitle] = useState(movie?.title ?? '');
  const [path, setPath] = useState(movie?.path ?? '');
  const [createdate, setCreatedate] = useState(movie?.createdate ?? '');
  const [uncensoredFlag, setUncensoredFlag] = useState<number>(movie?.uncensoredFlag ?? 0);
  const [mosaicRemovalFlag, setMosaicRemovalFlag] = useState<number>(movie?.mosaicRemovalFlag ?? 0);
  const [duration, setDuration] = useState<string>(
    movie?.duration != null ? String(movie.duration) : '0',
  );

  const errorFor = (field: string) =>
    fieldErrors.find((err) => err.field === field)?.message ?? null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const parsedDuration = duration.trim() === '' ? 0 : Number(duration);
    if (isEdit) {
      await onUpdate(movie.id, {
        title,
        path: path.trim() === '' ? null : path.trim(),
        createdate: createdate === '' ? null : createdate,
        uncensoredFlag,
        mosaicRemovalFlag,
        duration: parsedDuration,
      });
    } else {
      await onCreate({
        uid,
        title,
        path: path.trim() === '' ? null : path.trim(),
        createdate: createdate === '' ? null : createdate,
        uncensoredFlag,
        mosaicRemovalFlag,
        duration: parsedDuration,
      });
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="w-full max-w-xl rounded-2xl bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h2 className="text-base font-semibold text-slate-900">
            {isEdit ? `動画情報を編集 (#${movie.id})` : '新規動画を登録'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-6 py-5">
          {errorMessage && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {errorMessage}
            </div>
          )}

          <label className="block">
            <span className="text-xs font-semibold text-slate-700">
              UID {!isEdit && <span className="text-rose-500">*</span>}
            </span>
            <input
              type="text"
              required={!isEdit}
              disabled={isEdit}
              maxLength={128}
              value={uid}
              onChange={(e) => setUid(e.target.value)}
              placeholder="一意な識別子（例: movie-001）"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 disabled:bg-slate-100 disabled:text-slate-500"
            />
            {errorFor('uid') && <p className="mt-1 text-xs text-rose-600">{errorFor('uid')}</p>}
          </label>

          <label className="block">
            <span className="text-xs font-semibold text-slate-700">
              タイトル <span className="text-rose-500">*</span>
            </span>
            <input
              type="text"
              required
              maxLength={2056}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
            {errorFor('title') && <p className="mt-1 text-xs text-rose-600">{errorFor('title')}</p>}
          </label>

          <label className="block">
            <span className="text-xs font-semibold text-slate-700">ファイルパス</span>
            <input
              type="text"
              maxLength={2056}
              value={path}
              onChange={(e) => setPath(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900"
            />
          </label>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="text-xs font-semibold text-slate-700">作成日</span>
              <input
                type="date"
                value={createdate}
                onChange={(e) => setCreatedate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </label>

            <label className="block">
              <span className="text-xs font-semibold text-slate-700">再生時間（秒）</span>
              <input
                type="number"
                min={0}
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
              {errorFor('duration') && (
                <p className="mt-1 text-xs text-rose-600">{errorFor('duration')}</p>
              )}
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2.5 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={uncensoredFlag === 1}
                onChange={(e) => setUncensoredFlag(e.target.checked ? 1 : 0)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600"
              />
              Uncensored フラグ
            </label>

            <label className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2.5 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={mosaicRemovalFlag === 1}
                onChange={(e) => setMosaicRemovalFlag(e.target.checked ? 1 : 0)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600"
              />
              Mosaic Removal フラグ
            </label>
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              キャンセル
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {saving ? '保存中...' : isEdit ? '更新する' : '登録する'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
