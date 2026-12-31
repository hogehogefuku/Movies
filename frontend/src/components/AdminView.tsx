import {
  AlertCircle,
  AlertTriangle,
  Archive,
  ArrowLeft,
  CheckCircle2,
  Database,
  Film,
  FolderSearch,
  HardDrive,
  Image as ImageIcon,
  LayoutGrid,
  Loader2,
  Palette,
  Play,
  RefreshCw,
  ScanSearch,
  Settings,
  Sparkles,
  StopCircle,
  Tag,
  Terminal,
  Trash2,
  Wrench,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { adminApi } from '../api/adminApi';
import { ApiError } from '../api/movieApi';
import { DuplicateMovieChecker } from './DuplicateMovieChecker';
import { SearchPresetEditor } from './SearchPresetEditor';
import { ThemeManagerPanel } from './ThemeManagerPanel';
import { ThumbnailFailurePanel } from './ThumbnailFailurePanel';
import { VlcScenarioEditor } from './VlcScenarioEditor';
import type { Movie, SearchPreset } from '../types/movie';
import type { UiAnimationLevel, UiAppearanceSettings, UiThemeId } from '../types/theme';
import type { VlcScenario } from '../types/vlcScenario';
import type {
  AdminJob,
  AdminStatus,
  CleanupMissingMoviePreview,
  CleanupUnregisteredFilePreview,
  MovieRegisterMode,
  PictureRegisterMode,
  ThumbnailDiff,
  ThumbnailGenerateMode,
} from '../types/admin';

interface AdminViewProps {
  allMovies: Movie[];
  trayMovies: Movie[];
  traySkipIntro: boolean;
  vlcScenarios: VlcScenario[];
  scenarioLastUsedMap: Record<string, number>;
  initialTab?: AdminTab;
  onBackToVideos: () => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
  onRefreshMovies: () => void;
  onSearchPresetsUpdated: (presets: SearchPreset[]) => void;
  onVlcScenariosUpdated: (scenarios: VlcScenario[]) => void;
  onPlayVlcScenario: (scenario: VlcScenario) => void;
  currentTheme: UiThemeId;
  currentAnimation: UiAnimationLevel;
  onAppearanceChanged: (next: UiAppearanceSettings) => void;
}

export type AdminTab =
  | 'movie-ingest'
  | 'pictures'
  | 'maintenance'
  | 'duplicates'
  | 'search-presets'
  | 'vlc-scenarios'
  | 'appearance';

function formatJobTime(iso: string | null): string {
  if (!iso) {
    return '-';
  }
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return iso;
  }
  return d.toLocaleTimeString('ja-JP', { hour12: false });
}

function getStatusBadge(status: AdminJob['status']): { label: string; className: string } {
  switch (status) {
    case 'RUNNING':
      return {
        label: '実行中',
        className: 'bg-indigo-100 text-indigo-700 border-indigo-200',
      };
    case 'COMPLETED':
      return {
        label: '完了',
        className: 'bg-emerald-100 text-emerald-700 border-emerald-200',
      };
    case 'CANCELLED':
      return {
        label: '中断',
        className: 'bg-amber-100 text-amber-800 border-amber-200',
      };
    case 'FAILED':
      return {
        label: 'エラー',
        className: 'bg-rose-100 text-rose-700 border-rose-200',
      };
  }
}

export function AdminView({
  allMovies,
  trayMovies,
  traySkipIntro,
  vlcScenarios,
  scenarioLastUsedMap,
  initialTab = 'movie-ingest',
  onBackToVideos,
  onNotify,
  onRefreshMovies,
  onSearchPresetsUpdated,
  onVlcScenariosUpdated,
  onPlayVlcScenario,
  currentTheme,
  currentAnimation,
  onAppearanceChanged,
}: AdminViewProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>(initialTab);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);
  const [status, setStatus] = useState<AdminStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [statusError, setStatusError] = useState<string | null>(null);

  // Jobs state
  const [jobs, setJobs] = useState<AdminJob[]>([]);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [startingAction, setStartingAction] = useState<string | null>(null);
  const prevJobStatusRef = useRef<Record<string, AdminJob['status']>>({});
  const jobsVersionRef = useRef(0);

  // Movie DB register form (Phase 2)
  const [movieRegMode, setMovieRegMode] = useState<MovieRegisterMode>('unregistered');
  const [movieRegDays, setMovieRegDays] = useState<number>(1);
  const [movieRegDay, setMovieRegDay] = useState<string>(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [movieRegUid, setMovieRegUid] = useState<string>('');

  // Thumbnail generate form (Phase 2)
  const [thumbGenMode, setThumbGenMode] = useState<ThumbnailGenerateMode>('missing');
  const [thumbGenDays, setThumbGenDays] = useState<number>(1);
  const [thumbGenDay, setThumbGenDay] = useState<string>(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [thumbGenUid, setThumbGenUid] = useState<string>('');
  const [thumbGenOverwrite, setThumbGenOverwrite] = useState<boolean>(false);

  // Picture register form
  const [registerMode, setRegisterMode] = useState<PictureRegisterMode>('all');
  const [registerDays, setRegisterDays] = useState<number>(1);
  const [registerDay, setRegisterDay] = useState<string>(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [registerPrune, setRegisterPrune] = useState<boolean>(false);

  // Thumbnail diff state
  const [thumbDiff, setThumbDiff] = useState<ThumbnailDiff | null>(null);
  const [thumbDiffLoading, setThumbDiffLoading] = useState(false);
  const [thumbDeleting, setThumbDeleting] = useState(false);

  // Movie cleanup execute state
  const [cleanupExecuting, setCleanupExecuting] = useState(false);
  const [cleanupClearedAfterDelete, setCleanupClearedAfterDelete] = useState(false);
  const [duplicateRefreshSignal, setDuplicateRefreshSignal] = useState(0);
  const [failureRefreshSignal, setFailureRefreshSignal] = useState(0);

  const loadStatusAndJobs = useCallback(async () => {
    setStatusLoading(true);
    setStatusError(null);
    const jobsVersion = ++jobsVersionRef.current;

    const jobsPromise = adminApi
      .listJobs()
      .then((nextJobs) => {
        if (jobsVersion !== jobsVersionRef.current) {
          return;
        }
        for (const job of nextJobs) {
          prevJobStatusRef.current[job.jobId] = job.status;
        }
        setJobs(nextJobs);
        if (nextJobs.length > 0) {
          setSelectedJobId((prev) => prev ?? nextJobs[0].jobId);
        }
      });

    const statusPromise = adminApi.getStatus().then((nextStatus) => {
      setStatus(nextStatus);
    });

    try {
      await Promise.all([statusPromise, jobsPromise]);
    } catch (err) {
      setStatusError(
        err instanceof ApiError ? err.message : '管理ステータスの取得に失敗しました。',
      );
    } finally {
      setStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatusAndJobs();
  }, [loadStatusAndJobs]);

  const runningJob = useMemo(() => jobs.find((j) => j.status === 'RUNNING') ?? null, [jobs]);
  const hasRunningJob = runningJob !== null;
  const isJobLocked = startingAction !== null || hasRunningJob;

  // Poll running jobs every 1 second
  useEffect(() => {
    if (!hasRunningJob) {
      return;
    }
    const timer = window.setInterval(() => {
      const pollVersion = ++jobsVersionRef.current;
      void adminApi
        .listJobs()
        .then((nextJobs) => {
          if (pollVersion !== jobsVersionRef.current) {
            return;
          }
          setJobs(nextJobs);
          let anyFinished = false;
          let movieDataChanged = false;
          for (const job of nextJobs) {
            const prev = prevJobStatusRef.current[job.jobId];
            if (prev === 'RUNNING' && job.status !== 'RUNNING') {
              anyFinished = true;
              if (job.status === 'COMPLETED') {
                onNotify('success', `「${job.title}」が完了しました。`);
                if (job.type === 'movies-cleanup-scan') {
                  setCleanupClearedAfterDelete(false);
                }
                if (job.type === 'movies-duplicate-scan') {
                  setDuplicateRefreshSignal((prev) => prev + 1);
                }
                if (
                  job.type === 'thumbnails-generate' ||
                  job.type === 'movies-register-and-thumbnails'
                ) {
                  setFailureRefreshSignal((prev) => prev + 1);
                }
                if (
                  job.type === 'movies-register' ||
                  job.type === 'movies-register-and-thumbnails'
                ) {
                  movieDataChanged = true;
                }
              } else if (job.status === 'FAILED') {
                onNotify('error', `「${job.title}」が失敗しました: ${job.errorMessage ?? ''}`);
              } else if (job.status === 'CANCELLED') {
                onNotify('error', `「${job.title}」を中断しました。`);
              }
            }
            prevJobStatusRef.current[job.jobId] = job.status;
          }
          if (movieDataChanged) {
            onRefreshMovies();
          }
          if (anyFinished) {
            void adminApi
              .getStatus()
              .then((s) => setStatus(s))
              .catch(() => {
                // ignore transient refresh error
              });
          }
        })
        .catch(() => {
          // ignore transient poll error
        });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [hasRunningJob, onNotify, onRefreshMovies]);

  const registerJob = useCallback((job: AdminJob) => {
    jobsVersionRef.current += 1;
    prevJobStatusRef.current[job.jobId] = job.status;
    setJobs((prev) => [job, ...prev.filter((item) => item.jobId !== job.jobId)]);
    setSelectedJobId(job.jobId);
  }, []);

  const selectedJob = useMemo(
    () => jobs.find((j) => j.jobId === selectedJobId) ?? jobs[0] ?? null,
    [jobs, selectedJobId],
  );

  const latestCleanupScanJob = useMemo(
    () =>
      jobs.find((j) => j.type === 'movies-cleanup-scan' && j.status === 'COMPLETED') ?? null,
    [jobs],
  );

  const runJobStarter = async (key: string, starter: () => Promise<AdminJob>) => {
    setStartingAction(key);
    try {
      const job = await starter();
      registerJob(job);
      onNotify('success', `「${job.title}」を開始しました。`);
    } catch (err) {
      onNotify('error', err instanceof ApiError ? err.message : 'ジョブの開始に失敗しました。');
    } finally {
      setStartingAction(null);
    }
  };

  const handleStartMovieRegister = () => {
    if (movieRegMode === 'uid' && !movieRegUid.trim()) {
      onNotify('error', '対象 UID を入力してください。');
      return;
    }
    void runJobStarter('movies-register', () =>
      adminApi.startMovieRegister({
        mode: movieRegMode,
        days: movieRegMode === 'days' ? movieRegDays : undefined,
        day: movieRegMode === 'day' ? movieRegDay : undefined,
        uid: movieRegMode === 'uid' ? movieRegUid.trim() : undefined,
      }),
    );
  };

  const handleStartThumbnailGenerate = () => {
    if (thumbGenMode === 'uid' && !thumbGenUid.trim()) {
      onNotify('error', '対象 UID を入力してください。');
      return;
    }
    if (thumbGenMode === 'all' && thumbGenOverwrite) {
      const ok = window.confirm(
        '全件上書き再生成は動画本数に応じて非常に長い時間がかかります。実行してもよろしいですか？',
      );
      if (!ok) {
        return;
      }
    }
    void runJobStarter('thumbnails-generate', () =>
      adminApi.startThumbnailGenerate({
        mode: thumbGenMode,
        days: thumbGenMode === 'days' ? thumbGenDays : undefined,
        day: thumbGenMode === 'day' ? thumbGenDay : undefined,
        uid: thumbGenMode === 'uid' ? thumbGenUid.trim() : undefined,
        overwrite: thumbGenMode === 'uid' ? true : thumbGenOverwrite,
      }),
    );
  };

  const handleStartPictureRegister = () => {
    if (registerMode === 'all' && registerPrune) {
      const ok = window.confirm(
        'prune（NAS 上に存在しないフォルダの picture_info レコード削除）が有効です。実行してもよろしいですか？',
      );
      if (!ok) {
        return;
      }
    }
    void runJobStarter('pictures-register', () =>
      adminApi.startPictureRegister({
        mode: registerMode,
        days: registerMode === 'days' ? registerDays : undefined,
        day: registerMode === 'day' ? registerDay : undefined,
        prune: registerMode === 'all' ? registerPrune : false,
      }),
    );
  };

  const handleCancelJob = async (jobId: string) => {
    try {
      const updated = await adminApi.cancelJob(jobId);
      setJobs((prev) => prev.map((j) => (j.jobId === jobId ? updated : j)));
      onNotify('success', 'キャンセル要求を送信しました。');
    } catch (err) {
      onNotify('error', err instanceof ApiError ? err.message : 'キャンセルに失敗しました。');
    }
  };

  const handleCheckThumbDiff = async () => {
    setThumbDiffLoading(true);
    try {
      const diff = await adminApi.getThumbnailDiff();
      setThumbDiff(diff);
      onNotify(
        'success',
        `サムネイルチェック完了（一致 ${diff.matchedCount} / 不足 ${diff.missingCount}${
          diff.excludedCount > 0 ? ` / 自動除外 ${diff.excludedCount}` : ''
        } / ゴミ ${diff.orphanedCount}）`,
      );
    } catch (err) {
      onNotify(
        'error',
        err instanceof ApiError ? err.message : 'サムネイル整合性チェックに失敗しました。',
      );
    } finally {
      setThumbDiffLoading(false);
    }
  };

  const handleDeleteOrphanedThumbnails = async () => {
    if (!thumbDiff || thumbDiff.orphanedCount === 0) {
      return;
    }
    const ok = window.confirm(
      `DB に存在しないゴミサムネイル ${thumbDiff.orphanedCount.toLocaleString()} 件を削除します。元に戻せません。実行しますか？`,
    );
    if (!ok) {
      return;
    }
    setThumbDeleting(true);
    try {
      const res = await adminApi.deleteOrphanedThumbnails();
      onNotify(
        'success',
        `ゴミサムネイルを ${res.deletedCount.toLocaleString()} 件削除しました（失敗: ${res.failedCount} 件）。`,
      );
      const [nextStatus, nextDiff] = await Promise.all([
        adminApi.getStatus(),
        adminApi.getThumbnailDiff(),
      ]);
      setStatus(nextStatus);
      setThumbDiff(nextDiff);
    } catch (err) {
      onNotify(
        'error',
        err instanceof ApiError ? err.message : 'ゴミサムネイルの削除に失敗しました。',
      );
    } finally {
      setThumbDeleting(false);
    }
  };

  const handleExecuteMovieCleanup = async () => {
    if (!latestCleanupScanJob) {
      return;
    }
    const missingInfo = Number(latestCleanupScanJob.summary.missingMovieInfoCount ?? 0);
    const missingStats = Number(latestCleanupScanJob.summary.missingMovieStatsCount ?? 0);
    const ok = window.confirm(
      `ディスク上に存在しないレコードを削除します。\n・movieinfo: ${missingInfo} 件\n・movie_stats: ${missingStats} 件\n実行してもよろしいですか？`,
    );
    if (!ok) {
      return;
    }
    setCleanupExecuting(true);
    try {
      const res = await adminApi.executeMovieCleanup();
      setCleanupClearedAfterDelete(true);
      onNotify(
        'success',
        `削除完了: movieinfo ${res.deletedMovieInfoCount} 件 / movie_stats ${res.deletedMovieStatsCount} 件`,
      );
      onRefreshMovies();
      const nextStatus = await adminApi.getStatus();
      setStatus(nextStatus);
    } catch (err) {
      onNotify('error', err instanceof ApiError ? err.message : 'DB クリーンアップ削除に失敗しました。');
    } finally {
      setCleanupExecuting(false);
    }
  };

  const cleanupSummary = latestCleanupScanJob?.summary ?? null;
  const cleanupCanExecute =
    !cleanupClearedAfterDelete && Boolean(cleanupSummary?.canExecuteDelete);
  const cleanupMissingPreview = Array.isArray(cleanupSummary?.missingMovieInfoPreview)
    ? (cleanupSummary.missingMovieInfoPreview as CleanupMissingMoviePreview[])
    : [];
  const cleanupUnregisteredPreview = Array.isArray(cleanupSummary?.unregisteredFilePreview)
    ? (cleanupSummary.unregisteredFilePreview as CleanupUnregisteredFilePreview[])
    : [];

  return (
    <div className="space-y-5">
      {/* Header card */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-800 text-white">
              <Settings className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">管理者メニュー</h2>
              <p className="text-xs text-slate-500">
                動画 DB 登録・サムネイル自動生成・静止画 ZIP 解凍/同期・整合性メンテナンス
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={statusLoading}
              onClick={() => void loadStatusAndJobs()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${statusLoading ? 'animate-spin' : ''}`} />
              状態を再読込
            </button>
            <button
              type="button"
              onClick={onBackToVideos}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              動画ビューアへ戻る
            </button>
          </div>
        </div>

        {statusError && (
          <div className="mt-4 flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {statusError}
          </div>
        )}

        {/* Status summary cards */}
        <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>動画 DB</span>
              <Film className="h-4 w-4 text-indigo-600" />
            </div>
            <div className="mt-1 text-xl font-bold text-slate-900">
              {status ? status.movieCount.toLocaleString() : '-'}
              <span className="ml-1 text-xs font-normal text-slate-500">件</span>
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              統計レコード: {status ? status.movieStatsCount.toLocaleString() : '-'} 件
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>静止画 DB</span>
              <ImageIcon className="h-4 w-4 text-emerald-600" />
            </div>
            <div className="mt-1 text-xl font-bold text-slate-900">
              {status ? status.pictureCount.toLocaleString() : '-'}
              <span className="ml-1 text-xs font-normal text-slate-500">作品</span>
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              統計レコード: {status ? status.pictureStatsCount.toLocaleString() : '-'} 件
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>サムネイル画像</span>
              <HardDrive className="h-4 w-4 text-amber-600" />
            </div>
            <div className="mt-1 text-xl font-bold text-slate-900">
              {status ? status.thumbnailCount.toLocaleString() : '-'}
              <span className="ml-1 text-xs font-normal text-slate-500">枚</span>
            </div>
            <div className="mt-1 flex items-center gap-1.5 text-[11px]">
              <span
                className={`inline-block h-2 w-2 rounded-full ${
                  status?.thumbnailsDirAccessible ? 'bg-emerald-500' : 'bg-rose-400'
                }`}
              />
              <span className="text-slate-600">
                {status?.thumbnailsDirAccessible ? 'フォルダ接続OK' : 'フォルダ未接続'}
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>未解凍 ZIP / 環境</span>
              <Archive className="h-4 w-4 text-violet-600" />
            </div>
            <div className="mt-1 text-xl font-bold text-slate-900">
              {status ? status.pendingZipCount.toLocaleString() : '-'}
              <span className="ml-1 text-xs font-normal text-slate-500">件</span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1 text-slate-600">
                <span
                  className={`inline-block h-2 w-2 rounded-full ${
                    status?.picturesRootAccessible ? 'bg-emerald-500' : 'bg-rose-400'
                  }`}
                />
                NAS静止画
              </span>
              <span className="inline-flex items-center gap-1 text-slate-600">
                <span
                  className={`inline-block h-2 w-2 rounded-full ${
                    status?.ffmpegAvailable ? 'bg-emerald-500' : 'bg-amber-400'
                  }`}
                />
                FFmpeg
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Running job lock banner */}
      {runningJob && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-xs text-indigo-900">
          <div className="flex items-center gap-2 font-medium">
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-indigo-600" />
            <span>
              管理ジョブ「<strong>{runningJob.title}</strong>
              」を実行中のため、完了または中断するまで他のジョブはロックされています。
            </span>
          </div>
          <button
            type="button"
            onClick={() => setSelectedJobId(runningJob.jobId)}
            className="rounded-md border border-indigo-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
          >
            進捗ログを見る
          </button>
        </div>
      )}

      {/* Section tabs */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setActiveTab('movie-ingest')}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-4 py-2 text-xs font-semibold transition ${
            activeTab === 'movie-ingest'
              ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Film className="h-4 w-4" />
          動画登録・サムネイル生成
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('pictures')}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-4 py-2 text-xs font-semibold transition ${
            activeTab === 'pictures'
              ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <ImageIcon className="h-4 w-4" />
          静止画管理（ZIP 解凍・DB 登録）
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('maintenance')}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-4 py-2 text-xs font-semibold transition ${
            activeTab === 'maintenance'
              ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Wrench className="h-4 w-4" />
          整合性チェック・DB 整理
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('duplicates')}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-4 py-2 text-xs font-semibold transition ${
            activeTab === 'duplicates'
              ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <ScanSearch className="h-4 w-4" />
          重複動画チェック
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('search-presets')}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-4 py-2 text-xs font-semibold transition ${
            activeTab === 'search-presets'
              ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Tag className="h-4 w-4" />
          検索 TIPS 編集
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('vlc-scenarios')}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-4 py-2 text-xs font-semibold transition ${
            activeTab === 'vlc-scenarios'
              ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <LayoutGrid className="h-4 w-4" />
          6画面シナリオ
          {vlcScenarios.length > 0 && (
            <span
              className={`rounded-full px-1.5 py-0.2 font-mono text-[10px] ${
                activeTab === 'vlc-scenarios'
                  ? 'bg-white/20 text-white'
                  : 'bg-indigo-50 text-indigo-700'
              }`}
            >
              {vlcScenarios.length}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('appearance')}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-4 py-2 text-xs font-semibold transition ${
            activeTab === 'appearance'
              ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Palette className="h-4 w-4" />
          見た目（テーマ）
        </button>
      </div>

      {/* Tab 1: Movie Ingest & Thumbnail Generation (Phase 2) */}
      {activeTab === 'movie-ingest' && (
        <div className="space-y-4">
          {/* Quick 1-click movie ingest */}
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-5 shadow-xs">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Sparkles className="h-4 w-4 text-indigo-600" />
              新着動画ワンクリック取り込み（DB 登録 ＋ 不足サムネイル自動生成）
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              NAS（<code>Vol1/1</code>・<code>Vol2</code>）に追加した動画を{' '}
              <code>ffprobe</code> で再生時間解析して <code>movieinfo</code>{' '}
              へ登録し、続けて未生成の 3×10 グリッドサムネイルを自動作成します。
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={isJobLocked}
                onClick={() =>
                  void runJobStarter('movies-combo-unregistered', () =>
                    adminApi.startMovieRegisterAndThumbnails({ mode: 'unregistered' }),
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50"
              >
                {startingAction === 'movies-combo-unregistered' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Play className="h-3.5 w-3.5" />
                )}
                未登録動画を登録 ＋ サムネイル生成（おすすめ）
              </button>
              <button
                type="button"
                disabled={isJobLocked}
                onClick={() =>
                  void runJobStarter('movies-combo-days', () =>
                    adminApi.startMovieRegisterAndThumbnails({ mode: 'days', days: 1 }),
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-300 bg-white px-3.5 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50"
              >
                {startingAction === 'movies-combo-days' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Play className="h-3.5 w-3.5" />
                )}
                直近 1 日分を登録 ＋ サムネイル生成
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Movie DB Register (DbRegister) */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Database className="h-4 w-4 text-indigo-600" />
                動画 DB 登録・更新（DbRegister）
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                <code>.mp4 / .avi / .m4v / .wmv</code> をスキャンして <code>movieinfo</code> を
                UPSERT します（<code>movie_stats</code>・フラグは保持されます）。
              </p>

              <div className="mt-4 space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">スキャン範囲</label>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {(
                      [
                        ['unregistered', '未登録のみ'],
                        ['days', '直近 N 日'],
                        ['day', '特定日付'],
                        ['all', '全件'],
                        ['uid', 'UID 指定'],
                      ] as const
                    ).map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() => setMovieRegMode(value)}
                        className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                          movieRegMode === value
                            ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {movieRegMode === 'days' && (
                  <div>
                    <label
                      htmlFor="admin-movie-days"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      対象日数（日前まで）
                    </label>
                    <input
                      id="admin-movie-days"
                      type="number"
                      min={1}
                      max={365}
                      value={movieRegDays}
                      onChange={(e) => setMovieRegDays(Math.max(1, Number(e.target.value) || 1))}
                      className="mt-1 w-28 rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900"
                    />
                  </div>
                )}

                {movieRegMode === 'day' && (
                  <div>
                    <label
                      htmlFor="admin-movie-day"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      対象日付
                    </label>
                    <input
                      id="admin-movie-day"
                      type="date"
                      value={movieRegDay}
                      onChange={(e) => setMovieRegDay(e.target.value)}
                      className="mt-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900"
                    />
                  </div>
                )}

                {movieRegMode === 'uid' && (
                  <div>
                    <label
                      htmlFor="admin-movie-uid"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      対象 UID（128 文字 SHA-512）
                    </label>
                    <input
                      id="admin-movie-uid"
                      type="text"
                      value={movieRegUid}
                      onChange={(e) => setMovieRegUid(e.target.value)}
                      placeholder="対象動画の UID を貼り付け"
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs text-slate-900"
                    />
                  </div>
                )}

                <div className="pt-1">
                  <button
                    type="button"
                    disabled={isJobLocked}
                    onClick={handleStartMovieRegister}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50"
                  >
                    {startingAction === 'movies-register' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Database className="h-3.5 w-3.5" />
                    )}
                    動画 DB 登録を実行
                  </button>
                </div>
              </div>
            </div>

            {/* Thumbnail Generator (ThumbnailMake) */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Sparkles className="h-4 w-4 text-amber-600" />
                3×10 サムネイル自動生成（ThumbnailMake）
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                FFmpeg で動画から等間隔に 30 シーンを抽出し、3 列 × 10 行（幅 960px）の JPEG
                サムネイルを <code>C:/MovieThumbnails</code> へ直接保存します。
              </p>

              <div className="mt-4 space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">生成対象</label>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {(
                      [
                        ['missing', '未生成のみ（DB基準）'],
                        ['days', '直近 N 日'],
                        ['day', '特定日付'],
                        ['all', '全件'],
                        ['uid', 'UID 指定（強制再生成）'],
                      ] as const
                    ).map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() => {
                          setThumbGenMode(value);
                          if (value === 'missing') {
                            setThumbGenOverwrite(false);
                          }
                        }}
                        className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                          thumbGenMode === value
                            ? 'border-amber-600 bg-amber-50 text-amber-800'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {thumbGenMode === 'days' && (
                  <div>
                    <label
                      htmlFor="admin-thumb-days"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      対象日数（日前まで）
                    </label>
                    <input
                      id="admin-thumb-days"
                      type="number"
                      min={1}
                      max={365}
                      value={thumbGenDays}
                      onChange={(e) => setThumbGenDays(Math.max(1, Number(e.target.value) || 1))}
                      className="mt-1 w-28 rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900"
                    />
                  </div>
                )}

                {thumbGenMode === 'day' && (
                  <div>
                    <label
                      htmlFor="admin-thumb-day"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      対象日付
                    </label>
                    <input
                      id="admin-thumb-day"
                      type="date"
                      value={thumbGenDay}
                      onChange={(e) => setThumbGenDay(e.target.value)}
                      className="mt-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900"
                    />
                  </div>
                )}

                {thumbGenMode === 'uid' && (
                  <div>
                    <label
                      htmlFor="admin-thumb-uid"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      対象 UID（既存サムネイルを上書き再生成）
                    </label>
                    <input
                      id="admin-thumb-uid"
                      type="text"
                      value={thumbGenUid}
                      onChange={(e) => setThumbGenUid(e.target.value)}
                      placeholder="再生成したい動画の UID を貼り付け"
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs text-slate-900"
                    />
                  </div>
                )}

                {(thumbGenMode === 'days' || thumbGenMode === 'day' || thumbGenMode === 'all') && (
                  <label className="flex items-center gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={thumbGenOverwrite}
                      onChange={(e) => setThumbGenOverwrite(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    既存のサムネイルがある場合も上書き再生成する
                  </label>
                )}

                <div className="pt-1">
                  <button
                    type="button"
                    disabled={isJobLocked}
                    onClick={handleStartThumbnailGenerate}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-amber-700 disabled:opacity-50"
                  >
                    {startingAction === 'thumbnails-generate' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    サムネイル生成を実行
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Pictures Admin */}
      {activeTab === 'pictures' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Quick 1-click & Unzip */}
          <div className="space-y-4">
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-5 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Play className="h-4 w-4 text-indigo-600" />
                  新着静止画ワンクリック取り込み
                </div>
                {status && status.pendingZipCount > 0 && (
                  <span className="rounded-full bg-indigo-600 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                    未解凍 ZIP {status.pendingZipCount} 件
                  </span>
                )}
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                NAS（Vol1/Pictures）内の ZIP ファイルを一括解凍して <code>Pictures_WORK</code>{' '}
                へ退避し、続けて静止画 DB（<code>picture_info</code>）への全件登録・更新を自動実行します。
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={isJobLocked}
                  onClick={() =>
                    void runJobStarter('pictures-unzip-and-register', () =>
                      adminApi.startPictureUnzipAndRegister(),
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50"
                >
                  {startingAction === 'pictures-unzip-and-register' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Play className="h-3.5 w-3.5" />
                  )}
                  ZIP 解凍 ＋ DB 登録を実行
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Archive className="h-4 w-4 text-violet-600" />
                静止画 ZIP 解凍のみ
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                同名フォルダが既に存在する場合はスキップし、二重フォルダを自動展開しながら安全に解凍します。解凍済みの
                ZIP ファイルは <code>Pictures_WORK</code> に移動されます。
              </p>
              <div className="mt-4">
                <button
                  type="button"
                  disabled={isJobLocked}
                  onClick={() =>
                    void runJobStarter('pictures-unzip', () => adminApi.startPictureUnzip())
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  {startingAction === 'pictures-unzip' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Archive className="h-3.5 w-3.5" />
                  )}
                  ZIP 解凍を実行
                </button>
              </div>
            </div>
          </div>

          {/* Picture DB Register form */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Database className="h-4 w-4 text-emerald-600" />
              静止画 DB 登録・同期（PictureDbRegister）
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              NAS の静止画フォルダをスキャンし、<code>picture_info</code> を UPSERT
              します。お気に入り・作者名・開始/終了ページ（<code>picture_stats</code>）は保持されます。
            </p>

            <div className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700">スキャン範囲</label>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {(
                    [
                      ['all', '全件スキャン (-ALL)'],
                      ['days', '直近 N 日 (--days)'],
                      ['day', '特定日付 (--day)'],
                    ] as const
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => {
                        setRegisterMode(value);
                        if (value !== 'all') {
                          setRegisterPrune(false);
                        }
                      }}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                        registerMode === value
                          ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {registerMode === 'days' && (
                <div>
                  <label
                    htmlFor="admin-pic-days"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    対象日数（日前まで）
                  </label>
                  <input
                    id="admin-pic-days"
                    type="number"
                    min={1}
                    max={365}
                    value={registerDays}
                    onChange={(e) => setRegisterDays(Math.max(1, Number(e.target.value) || 1))}
                    className="mt-1 w-28 rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900"
                  />
                </div>
              )}

              {registerMode === 'day' && (
                <div>
                  <label
                    htmlFor="admin-pic-day"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    対象日付
                  </label>
                  <input
                    id="admin-pic-day"
                    type="date"
                    value={registerDay}
                    onChange={(e) => setRegisterDay(e.target.value)}
                    className="mt-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900"
                  />
                </div>
              )}

              {registerMode === 'all' && (
                <label className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900">
                  <input
                    type="checkbox"
                    checked={registerPrune}
                    onChange={(e) => setRegisterPrune(e.target.checked)}
                    className="mt-0.5 rounded border-amber-400"
                  />
                  <span>
                    <strong className="font-semibold">
                      NAS から削除されたフォルダを DB から整理（--prune）
                    </strong>
                    <span className="mt-0.5 block text-[11px] text-amber-800">
                      0 件スキャン時は安全のため自動スキップされます。
                    </span>
                  </span>
                </label>
              )}

              <div className="pt-1">
                <button
                  type="button"
                  disabled={isJobLocked}
                  onClick={handleStartPictureRegister}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50"
                >
                  {startingAction === 'pictures-register' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Database className="h-3.5 w-3.5" />
                  )}
                  静止画 DB 登録・同期を実行
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Integrity & Cleanup */}
      {activeTab === 'maintenance' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Thumbnail Diff (DiffReport) */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <FolderSearch className="h-4 w-4 text-amber-600" />
                サムネイル整合性チェック（DiffReport）
              </div>
              <button
                type="button"
                disabled={thumbDiffLoading}
                onClick={() => void handleCheckThumbDiff()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-900 disabled:opacity-50"
              >
                {thumbDiffLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FolderSearch className="h-3.5 w-3.5" />
                )}
                チェック実行
              </button>
            </div>
            <p className="mt-2 text-xs text-slate-600">
              <code>movieinfo</code> とサムネイルフォルダの <code>.jpg</code>{' '}
              を突き合わせ、画像不足・DB
              未登録のゴミ画像を検出します（自動除外リストの動画は画像不足から除外されます）。
            </p>

            {thumbDiff && (
              <div className="mt-4 space-y-3">
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg bg-emerald-50 p-2">
                    <div className="text-[11px] text-emerald-700">正常ペア</div>
                    <div className="text-base font-bold text-emerald-900">
                      {thumbDiff.matchedCount.toLocaleString()}
                    </div>
                  </div>
                  <div className="rounded-lg bg-amber-50 p-2">
                    <div className="text-[11px] text-amber-700">画像不足</div>
                    <div className="text-base font-bold text-amber-900">
                      {thumbDiff.missingCount.toLocaleString()}
                    </div>
                  </div>
                  <div className="rounded-lg bg-rose-50 p-2">
                    <div className="text-[11px] text-rose-700">ゴミ画像</div>
                    <div className="text-base font-bold text-rose-900">
                      {thumbDiff.orphanedCount.toLocaleString()}
                    </div>
                  </div>
                </div>

                {thumbDiff.excludedCount > 0 && (
                  <p className="text-[11px] text-slate-500">
                    ※ 自動除外リスト（サムネイル生成失敗）の{' '}
                    <span className="font-semibold text-slate-700">
                      {thumbDiff.excludedCount.toLocaleString()} 件
                    </span>{' '}
                    は「画像不足」から除外しています。
                  </p>
                )}

                {thumbDiff.missingCount > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/70 p-3">
                    <span className="text-xs font-medium text-amber-900">
                      未生成のサムネイル {thumbDiff.missingCount.toLocaleString()} 件を自動生成できます
                    </span>
                    <button
                      type="button"
                      disabled={isJobLocked}
                      onClick={() =>
                        void runJobStarter('thumbnails-missing-shortcut', () =>
                          adminApi.startThumbnailGenerate({ mode: 'missing' }),
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      不足分を一括生成
                    </button>
                  </div>
                )}

                {thumbDiff.orphanedCount > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50/70 p-3">
                    <span className="text-xs font-medium text-rose-800">
                      DB に存在しないサムネイル {thumbDiff.orphanedCount.toLocaleString()} 件を削除できます
                    </span>
                    <button
                      type="button"
                      disabled={thumbDeleting || hasRunningJob}
                      onClick={() => void handleDeleteOrphanedThumbnails()}
                      className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                    >
                      {thumbDeleting ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                      ゴミサムネイル削除
                    </button>
                  </div>
                )}

                {thumbDiff.missingItems.length > 0 && (
                  <details className="rounded-lg border border-slate-200 bg-slate-50/60 p-2.5 text-xs">
                    <summary className="cursor-pointer font-semibold text-slate-700">
                      画像不足リスト（先頭 {thumbDiff.missingItems.length} / {thumbDiff.missingCount}{' '}
                      件）
                    </summary>
                    <ul className="mt-2 max-h-44 space-y-1 overflow-y-auto font-mono text-[11px] text-slate-600">
                      {thumbDiff.missingItems.map((item) => (
                        <li key={item.uid} className="truncate">
                          #{item.id} {item.title}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}

                {thumbDiff.orphanedItems.length > 0 && (
                  <details className="rounded-lg border border-slate-200 bg-slate-50/60 p-2.5 text-xs">
                    <summary className="cursor-pointer font-semibold text-slate-700">
                      ゴミ画像リスト（先頭 {thumbDiff.orphanedItems.length} /{' '}
                      {thumbDiff.orphanedCount} 件）
                    </summary>
                    <ul className="mt-2 max-h-44 space-y-1 overflow-y-auto font-mono text-[11px] text-slate-600">
                      {thumbDiff.orphanedItems.map((item) => (
                        <li key={item.fileName} className="truncate">
                          {item.fileName}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            )}
          </div>

          {/* Movie DB Cleaner (DbCleaner 2-step) */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Trash2 className="h-4 w-4 text-rose-600" />
                動画 DB クリーンアップ（DbCleaner）
              </div>
              <button
                type="button"
                disabled={isJobLocked}
                onClick={() =>
                  void runJobStarter('movies-cleanup-scan', () =>
                    adminApi.startMovieCleanupScan(),
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-900 disabled:opacity-50"
              >
                {startingAction === 'movies-cleanup-scan' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FolderSearch className="h-3.5 w-3.5" />
                )}
                Step 1: プレビュースキャン
              </button>
            </div>
            <p className="mt-2 text-xs text-slate-600">
              NAS（Vol1/1・Vol2）の実ファイルを走査し、削除済み動画の DB
              レコードと未登録ファイルを検出します。削除は必ずプレビュー確認後に実行します。
            </p>

            {cleanupSummary && (
              <div className="mt-4 space-y-3">
                <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
                  <div className="rounded-lg bg-slate-100 p-2">
                    <div className="text-[11px] text-slate-600">実ファイル</div>
                    <div className="text-base font-bold text-slate-900">
                      {Number(cleanupSummary.diskFileCount ?? 0).toLocaleString()}
                    </div>
                  </div>
                  <div className="rounded-lg bg-rose-50 p-2">
                    <div className="text-[11px] text-rose-700">不要 movieinfo</div>
                    <div className="text-base font-bold text-rose-900">
                      {Number(cleanupSummary.missingMovieInfoCount ?? 0).toLocaleString()}
                    </div>
                  </div>
                  <div className="rounded-lg bg-rose-50 p-2">
                    <div className="text-[11px] text-rose-700">不要 stats</div>
                    <div className="text-base font-bold text-rose-900">
                      {Number(cleanupSummary.missingMovieStatsCount ?? 0).toLocaleString()}
                    </div>
                  </div>
                  <div className="rounded-lg bg-indigo-50 p-2">
                    <div className="text-[11px] text-indigo-700">未登録動画</div>
                    <div className="text-base font-bold text-indigo-900">
                      {Number(cleanupSummary.unregisteredFileCount ?? 0).toLocaleString()}
                    </div>
                  </div>
                </div>

                {Number(cleanupSummary.inaccessibleRootCount ?? 0) > 0 && (
                  <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-800">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    一部のスキャン対象ルートに接続できなかったため、誤削除防止により削除ボタンは無効化されています。
                  </div>
                )}

                {cleanupCanExecute && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50/70 p-3">
                    <span className="text-xs font-medium text-rose-800">
                      Step 2: 検出された不要レコードを DB から削除できます
                    </span>
                    <button
                      type="button"
                      disabled={cleanupExecuting || hasRunningJob}
                      onClick={() => void handleExecuteMovieCleanup()}
                      className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                    >
                      {cleanupExecuting ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                      不要 DB レコードを削除実行
                    </button>
                  </div>
                )}

                {cleanupMissingPreview.length > 0 && (
                  <details className="rounded-lg border border-slate-200 bg-slate-50/60 p-2.5 text-xs">
                    <summary className="cursor-pointer font-semibold text-slate-700">
                      削除候補 movieinfo（先頭 {cleanupMissingPreview.length} 件）
                    </summary>
                    <ul className="mt-2 max-h-44 space-y-1 overflow-y-auto font-mono text-[11px] text-slate-600">
                      {cleanupMissingPreview.map((item) => (
                        <li key={item.uid} className="truncate">
                          #{item.id} {item.title}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}

                {cleanupUnregisteredPreview.length > 0 && (
                  <details className="rounded-lg border border-slate-200 bg-slate-50/60 p-2.5 text-xs">
                    <summary className="cursor-pointer font-semibold text-slate-700">
                      DB 未登録ファイル（先頭 {cleanupUnregisteredPreview.length} 件）
                    </summary>
                    <ul className="mt-2 max-h-44 space-y-1 overflow-y-auto font-mono text-[11px] text-slate-600">
                      {cleanupUnregisteredPreview.map((item) => (
                        <li key={item.uid} className="truncate" title={item.path}>
                          {item.fileName}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            )}
          </div>
          </div>

          <ThumbnailFailurePanel
            hasRunningJob={hasRunningJob}
            refreshSignal={failureRefreshSignal}
            onNotify={onNotify}
            onMovieDeleted={() => {
              onRefreshMovies();
              void adminApi
                .getStatus()
                .then((s) => setStatus(s))
                .catch(() => {
                  // ignore transient status refresh error
                });
            }}
          />
        </div>
      )}

      {/* Tab 4: Duplicate Movie Checker */}
      {activeTab === 'duplicates' && (
        <DuplicateMovieChecker
          isJobLocked={isJobLocked}
          refreshSignal={duplicateRefreshSignal}
          onStartJob={(key, starter) => void runJobStarter(key, starter)}
          onNotify={onNotify}
          onMovieDeleted={() => {
            onRefreshMovies();
            void adminApi
              .getStatus()
              .then((s) => setStatus(s))
              .catch(() => {
                // ignore transient status refresh error
              });
          }}
        />
      )}

      {/* Tab 5: Search Presets (検索 TIPS) Editor */}
      {activeTab === 'search-presets' && (
        <SearchPresetEditor onNotify={onNotify} onPresetsUpdated={onSearchPresetsUpdated} />
      )}

      {/* Tab 6: 6-Window VLC Scenarios */}
      {activeTab === 'vlc-scenarios' && (
        <div className="anim-view-enter">
          <VlcScenarioEditor
            allMovies={allMovies}
            trayMovies={trayMovies}
            traySkipIntro={traySkipIntro}
            scenarios={vlcScenarios}
            lastUsedMap={scenarioLastUsedMap}
            onScenariosUpdated={onVlcScenariosUpdated}
            onPlayScenario={onPlayVlcScenario}
            onNotify={onNotify}
          />
        </div>
      )}

      {/* Tab 7: Appearance (UI Theme Switcher) */}
      {activeTab === 'appearance' && (
        <div className="anim-view-enter">
          <ThemeManagerPanel
            currentTheme={currentTheme}
            currentAnimation={currentAnimation}
            onAppearanceChanged={onAppearanceChanged}
            onNotify={onNotify}
            onBackToVideos={onBackToVideos}
          />
        </div>
      )}

      {/* Live Job Monitor & Recent History */}
      {selectedJob && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
            <div className="flex items-center gap-2">
              <Terminal className="h-4 w-4 text-slate-700" />
              <h3 className="text-sm font-bold text-slate-900">実行ログ・ジョブモニター</h3>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${getStatusBadge(selectedJob.status).className}`}
              >
                {selectedJob.status === 'RUNNING' && (
                  <Loader2 className="h-3 w-3 animate-spin" />
                )}
                {selectedJob.status === 'COMPLETED' && <CheckCircle2 className="h-3 w-3" />}
                {getStatusBadge(selectedJob.status).label}
              </span>
            </div>

            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span>
                {selectedJob.title}（開始: {formatJobTime(selectedJob.startedAt)}
                {selectedJob.finishedAt ? ` / 終了: ${formatJobTime(selectedJob.finishedAt)}` : ''}
                ）
              </span>
              {selectedJob.status === 'RUNNING' && (
                <button
                  type="button"
                  onClick={() => void handleCancelJob(selectedJob.jobId)}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                >
                  <StopCircle className="h-3.5 w-3.5" />
                  中断
                </button>
              )}
            </div>
          </div>

          {selectedJob.total > 0 && (
            <div className="mt-3">
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span>進捗</span>
                <span>
                  {selectedJob.processed.toLocaleString()} / {selectedJob.total.toLocaleString()} (
                  {Math.min(100, Math.round((selectedJob.processed / selectedJob.total) * 100))}%)
                </span>
              </div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full rounded-full bg-indigo-600 transition-all"
                  style={{
                    width: `${Math.min(100, Math.round((selectedJob.processed / selectedJob.total) * 100))}%`,
                  }}
                />
              </div>
            </div>
          )}

          {selectedJob.errorMessage && (
            <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {selectedJob.errorMessage}
            </div>
          )}

          <div
            key={selectedJob.jobId}
            className="mt-3 max-h-56 overflow-y-auto rounded-lg bg-slate-900 p-3 font-mono text-[11px] leading-relaxed text-slate-100"
          >
            {selectedJob.logs.length === 0 ? (
              <div className="text-slate-400">ログ待機中...</div>
            ) : (
              selectedJob.logs.map((line, idx) => (
                <div key={`${selectedJob.jobId}-${idx}`} className="whitespace-pre-wrap break-all">
                  {line}
                </div>
              ))
            )}
          </div>

          {jobs.length > 1 && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3">
              <span className="text-[11px] font-semibold text-slate-500">最近のジョブ:</span>
              {jobs.slice(0, 8).map((job) => (
                <button
                  key={job.jobId}
                  type="button"
                  onClick={() => setSelectedJobId(job.jobId)}
                  className={`rounded-md border px-2 py-1 text-[11px] font-medium transition ${
                    job.jobId === selectedJob.jobId
                      ? 'border-slate-800 bg-slate-800 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {job.title} ({getStatusBadge(job.status).label})
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
