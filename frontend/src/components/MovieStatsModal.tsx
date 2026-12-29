import { Star, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { Movie, MovieStatsRequest } from '../types/movie';
import type { UiAnimationLevel } from '../types/theme';
import { StarBurst } from './StarBurst';

interface MovieStatsModalProps {
  movie: Movie;
  saving: boolean;
  errorMessage: string | null;
  animationLevel?: UiAnimationLevel;
  onClose: () => void;
  onSave: (uid: string, payload: MovieStatsRequest) => Promise<void>;
}

export function MovieStatsModal({
  movie,
  saving,
  errorMessage,
  animationLevel = 'subtle',
  onClose,
  onSave,
}: MovieStatsModalProps) {
  const [favoriteLevel, setFavoriteLevel] = useState<number>(movie.favoriteLevel);
  const [burstLevel, setBurstLevel] = useState<{ level: number; key: number }>({
    level: -1,
    key: 0,
  });
  const [accessCount, setAccessCount] = useState<string>(String(movie.accessCount));
  const [keywords, setKeywords] = useState<string>(movie.keywords ?? '');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const parsedAccess = accessCount.trim() === '' ? undefined : Number(accessCount);
    await onSave(movie.uid, {
      favoriteLevel,
      accessCount: parsedAccess,
      keywords: keywords.trim() === '' ? null : keywords.trim(),
    });
  };

  return (
    <div className="anim-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="anim-modal-panel w-full max-w-lg rounded-2xl bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">統計情報（movie_stats）編集</h2>
            <p className="mt-0.5 line-clamp-1 text-xs text-slate-500">{movie.title}</p>
          </div>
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

          <div>
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700">お気に入り度 (0〜5)</label>
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-700">
                <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                {favoriteLevel} / 5
              </span>
            </div>
            <div className="mt-2 grid grid-cols-6 gap-1.5">
              {Array.from({ length: 6 }, (_, n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => {
                    setFavoriteLevel(n);
                    if (n > 0) {
                      setBurstLevel((prev) => ({ level: n, key: prev.key + 1 }));
                    }
                  }}
                  className={`relative rounded-md py-1.5 text-xs font-semibold transition ${
                    favoriteLevel === n
                      ? 'bg-amber-500 text-white shadow-xs'
                      : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-amber-50'
                  }`}
                >
                  {n}
                  {burstLevel.level === n && (
                    <StarBurst burstKey={burstLevel.key} animationLevel={animationLevel} />
                  )}
                </button>
              ))}
            </div>
          </div>

          <label className="block">
            <span className="text-xs font-semibold text-slate-700">アクセス回数</span>
            <input
              type="number"
              min={0}
              value={accessCount}
              onChange={(e) => setAccessCount(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
            />
          </label>

          <label className="block">
            <span className="text-xs font-semibold text-slate-700">
              キーワード（カンマ区切り推奨・最大2000文字）
            </span>
            <textarea
              rows={3}
              maxLength={2000}
              value={keywords}
              onChange={(e) => setKeywords(e.target.value)}
              placeholder="例: favorite, classic, action"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
            />
          </label>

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
              {saving ? '保存中...' : '保存する'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
