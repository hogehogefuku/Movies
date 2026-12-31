import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  CopyPlus,
  Film,
  Grid3x3,
  ImageOff,
  Import,
  LayoutGrid,
  Loader2,
  Pencil,
  Play,
  Plus,
  Save,
  Search,
  Star,
  Tag,
  Trash2,
  Volume2,
  X,
  XCircle,
} from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { adminApi } from '../api/adminApi';
import { ApiError } from '../api/movieApi';
import type { Movie } from '../types/movie';
import type { VlcScenario, VlcScenarioSlot, VlcScenarioSortMode } from '../types/vlcScenario';
import {
  buildThumbnailUrl,
  buildVlcCloseAllUrl,
  canUseVlcPlayback,
  formatDuration,
} from '../utils/format';
import {
  THUMB_GRID_TOTAL_CELLS,
  collectDistinctScenarioTags,
  estimateGridCellStartTime,
  filterAndSortScenarios,
  findClosestGridCellIndex,
  formatScenarioTime,
  normalizeScenario,
  parseScenarioTags,
  parseScenarioTime,
} from '../utils/vlcScenario';

const MAX_SLOTS = 6;

interface EditableSlot {
  key: string;
  movieId: number | null;
  uid: string;
  startTimeSeconds: number;
  timeInput: string;
  searchQuery: string;
  pickerOpen: boolean;
}

interface VlcScenarioEditorProps {
  allMovies: Movie[];
  trayMovies: Movie[];
  traySkipIntro: boolean;
  scenarios: VlcScenario[];
  lastUsedMap: Record<string, number>;
  onScenariosUpdated: (next: VlcScenario[]) => void;
  onPlayScenario: (scenario: VlcScenario) => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

let slotKeyCounter = 0;
function nextSlotKey(): string {
  slotKeyCounter += 1;
  return `slot-${slotKeyCounter}`;
}

function createEmptySlot(): EditableSlot {
  return {
    key: nextSlotKey(),
    movieId: null,
    uid: '',
    startTimeSeconds: 0,
    timeInput: '00:00',
    searchQuery: '',
    pickerOpen: false,
  };
}

function toEditableSlots(slots: VlcScenarioSlot[]): EditableSlot[] {
  return slots.map((slot) => ({
    key: nextSlotKey(),
    movieId: slot.movieId,
    uid: slot.uid,
    startTimeSeconds: slot.startTimeSeconds,
    timeInput: formatScenarioTime(slot.startTimeSeconds),
    searchQuery: '',
    pickerOpen: false,
  }));
}

function MiniThumb({ uid, title }: { uid: string; title: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-slate-800 text-slate-400">
        <ImageOff className="h-4 w-4" />
      </div>
    );
  }
  return (
    <img
      src={buildThumbnailUrl(uid)}
      alt={title}
      loading="lazy"
      onError={() => setFailed(true)}
      className="h-full w-full object-cover object-center"
    />
  );
}

export function VlcScenarioEditor({
  allMovies,
  trayMovies,
  traySkipIntro,
  scenarios,
  lastUsedMap,
  onScenariosUpdated,
  onPlayScenario,
  onNotify,
}: VlcScenarioEditorProps) {
  const showVlc = canUseVlcPlayback();
  const [saving, setSaving] = useState(false);

  // List filter & sort state
  const [selectedTag, setSelectedTag] = useState('');
  const [sortMode, setSortMode] = useState<VlcScenarioSortMode>('order');
  const [filterQuery, setFilterQuery] = useState('');

  // Active editor state (null = list view only, 'new' = creating, or scenario.id = editing)
  const [editingId, setEditingId] = useState<string | null>(null);
  const [nameInput, setNameInput] = useState('');
  const [descInput, setDescInput] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [pinnedInput, setPinnedInput] = useState(false);
  const [slots, setSlots] = useState<EditableSlot[]>([]);

  const movieById = useMemo(() => new Map(allMovies.map((m) => [m.id, m])), [allMovies]);
  const movieByUid = useMemo(() => new Map(allMovies.map((m) => [m.uid, m])), [allMovies]);

  const distinctTags = useMemo(() => collectDistinctScenarioTags(scenarios), [scenarios]);
  const effectiveSelectedTag = useMemo(
    () => (distinctTags.some((item) => item.tag === selectedTag) ? selectedTag : ''),
    [distinctTags, selectedTag],
  );
  const displayedScenarios = useMemo(
    () =>
      filterAndSortScenarios(scenarios, {
        selectedTag: effectiveSelectedTag,
        query: filterQuery,
        sortMode,
        lastUsedMap,
        getExtraSearchText: (scenario) =>
          scenario.slots
            .map((slot) => {
              const m = movieById.get(slot.movieId) ?? movieByUid.get(slot.uid);
              return m ? `${m.title} ${m.keywords ?? ''}` : '';
            })
            .join(' '),
      }),
    [effectiveSelectedTag, filterQuery, lastUsedMap, movieById, movieByUid, scenarios, sortMode],
  );
  const canManualReorder =
    sortMode === 'order' && effectiveSelectedTag === '' && filterQuery.trim() === '';
  const currentDraftTags = useMemo(() => parseScenarioTags(tagsInput), [tagsInput]);

  const resolveMovie = (movieId: number | null, uid: string): Movie | undefined => {
    if (movieId != null) {
      const byId = movieById.get(movieId);
      if (byId) {
        return byId;
      }
    }
    return uid ? movieByUid.get(uid) : undefined;
  };

  const createSlotFromMovie = (movie: Movie): EditableSlot => {
    const startSec =
      traySkipIntro && movie.duration != null && movie.duration >= 60
        ? Math.floor(movie.duration * 0.2)
        : 0;
    return {
      key: nextSlotKey(),
      movieId: movie.id,
      uid: movie.uid,
      startTimeSeconds: startSec,
      timeInput: formatScenarioTime(startSec),
      searchQuery: '',
      pickerOpen: false,
    };
  };

  const openNewEditor = () => {
    setEditingId('new');
    setNameInput('');
    setDescInput('');
    setTagsInput('');
    setPinnedInput(false);
    setSlots([createEmptySlot()]);
  };

  const openNewEditorFromTray = () => {
    if (trayMovies.length === 0) {
      openNewEditor();
      return;
    }
    setEditingId('new');
    setNameInput('');
    setDescInput('');
    setTagsInput('');
    setPinnedInput(false);
    setSlots(trayMovies.slice(0, MAX_SLOTS).map(createSlotFromMovie));
  };

  const handleAppendTrayMovies = () => {
    if (trayMovies.length === 0) {
      return;
    }
    const filled = slots.filter((s) => s.movieId !== null && s.uid !== '');
    const remaining = MAX_SLOTS - filled.length;
    if (remaining <= 0) {
      onNotify('error', `すでに最大 ${MAX_SLOTS} 枠埋まっています。`);
      return;
    }
    const toAdd = trayMovies.slice(0, remaining).map(createSlotFromMovie);
    setSlots([...filled, ...toAdd]);
  };

  const openEditEditor = (scenario: VlcScenario) => {
    setEditingId(scenario.id);
    setNameInput(scenario.name);
    setDescInput(scenario.description ?? '');
    setTagsInput((scenario.tags ?? []).join(', '));
    setPinnedInput(Boolean(scenario.pinned));
    setSlots(scenario.slots.length > 0 ? toEditableSlots(scenario.slots) : [createEmptySlot()]);
  };

  const closeEditor = () => {
    setEditingId(null);
    setNameInput('');
    setDescInput('');
    setTagsInput('');
    setPinnedInput(false);
    setSlots([]);
  };

  const handleToggleTagInDraft = (tag: string) => {
    const existing = parseScenarioTags(tagsInput);
    const next = existing.includes(tag)
      ? existing.filter((t) => t !== tag)
      : existing.length < 10
        ? [...existing, tag]
        : existing;
    setTagsInput(next.join(', '));
  };

  const persistScenarios = async (nextList: VlcScenario[], successMessage: string) => {
    setSaving(true);
    try {
      const saved = await adminApi.updateVlcScenarios(nextList);
      onScenariosUpdated(saved.map(normalizeScenario));
      onNotify('success', successMessage);
      return true;
    } catch (err) {
      onNotify('error', err instanceof ApiError ? err.message : 'シナリオの保存に失敗しました。');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePin = async (scenario: VlcScenario) => {
    const nextPinned = !scenario.pinned;
    const next = scenarios.map((item) =>
      item.id === scenario.id ? { ...item, pinned: nextPinned } : item,
    );
    await persistScenarios(
      next,
      nextPinned
        ? `シナリオ「${scenario.name}」をピン留めしました。`
        : `シナリオ「${scenario.name}」のピン留めを解除しました。`,
    );
  };

  const handleMoveScenario = async (displayedIndex: number, delta: -1 | 1) => {
    const targetDisplayedIndex = displayedIndex + delta;
    if (targetDisplayedIndex < 0 || targetDisplayedIndex >= displayedScenarios.length) {
      return;
    }
    const sourceItem = displayedScenarios[displayedIndex];
    const targetItem = displayedScenarios[targetDisplayedIndex];
    if (Boolean(sourceItem.pinned) !== Boolean(targetItem.pinned)) {
      return;
    }
    const sourceIdx = scenarios.findIndex((s) => s.id === sourceItem.id);
    const targetIdx = scenarios.findIndex((s) => s.id === targetItem.id);
    if (sourceIdx < 0 || targetIdx < 0) {
      return;
    }
    const next = [...scenarios];
    [next[sourceIdx], next[targetIdx]] = [next[targetIdx], next[sourceIdx]];
    await persistScenarios(next, 'シナリオの並び順を更新しました。');
  };

  const handleDeleteScenario = async (scenario: VlcScenario) => {
    const ok = window.confirm(`シナリオ「${scenario.name}」を削除してもよろしいですか？`);
    if (!ok) {
      return;
    }
    const next = scenarios.filter((item) => item.id !== scenario.id);
    const done = await persistScenarios(next, `シナリオ「${scenario.name}」を削除しました。`);
    if (done && editingId === scenario.id) {
      closeEditor();
    }
  };

  const updateSlot = (index: number, updater: (prev: EditableSlot) => EditableSlot) => {
    setSlots((prev) => prev.map((item, idx) => (idx === index ? updater(item) : item)));
  };

  const handleMoveSlot = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= slots.length) {
      return;
    }
    setSlots((prev) => {
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const handleDuplicateSlot = (index: number) => {
    if (slots.length >= MAX_SLOTS) {
      onNotify('error', `スロットは最大 ${MAX_SLOTS} 枠までです。`);
      return;
    }
    const source = slots[index];
    const movie = resolveMovie(source.movieId, source.uid);
    const suggestedOffset =
      movie?.duration && movie.duration > 60
        ? Math.min(movie.duration - 10, source.startTimeSeconds + Math.floor(movie.duration / 7))
        : source.startTimeSeconds;
    const copy: EditableSlot = {
      key: nextSlotKey(),
      movieId: source.movieId,
      uid: source.uid,
      startTimeSeconds: Math.max(0, suggestedOffset),
      timeInput: formatScenarioTime(Math.max(0, suggestedOffset)),
      searchQuery: '',
      pickerOpen: false,
    };
    setSlots((prev) => {
      const next = [...prev];
      next.splice(index + 1, 0, copy);
      return next;
    });
  };

  const handleRemoveSlot = (index: number) => {
    setSlots((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSaveForm = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedName = nameInput.trim();
    if (!trimmedName) {
      onNotify('error', 'シナリオ名を入力してください。');
      return;
    }

    const builtSlots: VlcScenarioSlot[] = [];
    for (let i = 0; i < slots.length; i += 1) {
      const s = slots[i];
      if (s.movieId == null || !s.uid) {
        onNotify('error', `スロット #${i + 1} の動画を選択してください。`);
        return;
      }
      const parsedSec = parseScenarioTime(s.timeInput);
      if (parsedSec === null) {
        onNotify(
          'error',
          `スロット #${i + 1} の開始時間「${s.timeInput}」が不正です（MM:SS または秒数で入力してください）。`,
        );
        return;
      }
      builtSlots.push({
        movieId: s.movieId,
        uid: s.uid,
        startTimeSeconds: parsedSec,
      });
    }

    if (builtSlots.length === 0) {
      onNotify('error', '1 件以上の動画スロットを追加してください。');
      return;
    }

    const draft: VlcScenario = {
      id: editingId === 'new' ? '' : (editingId ?? ''),
      name: trimmedName,
      description: descInput.trim(),
      tags: parseScenarioTags(tagsInput),
      pinned: pinnedInput,
      slots: builtSlots,
    };

    const nextList =
      editingId === 'new'
        ? [...scenarios, draft]
        : scenarios.map((item) => (item.id === editingId ? draft : item));

    const ok = await persistScenarios(
      nextList,
      editingId === 'new'
        ? `シナリオ「${trimmedName}」を登録しました。`
        : `シナリオ「${trimmedName}」を更新しました。`,
    );
    if (ok) {
      closeEditor();
    }
  };

  return (
    <div className="space-y-4">
      {/* Header Card */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
              <LayoutGrid className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                6 画面 VLC シナリオ登録（{scenarios.length} 件）
              </h3>
              <p className="text-xs text-slate-500">
                好きな動画と開始時間（最大 6 枠）を名前付きシナリオとしてサーバ（
                <code>data/vlc-scenarios.json</code>
                ）へ保存し、動画一覧ヘッダーから 1 クリックで 3×2 同時再生できます。
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {showVlc && (
              <button
                type="button"
                onClick={() => {
                  window.location.href = buildVlcCloseAllUrl();
                }}
                title="起動中の VLC ウィンドウをすべて一括終了"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <XCircle className="h-4 w-4" />
                全停止
              </button>
            )}
            {trayMovies.length > 0 && (
              <button
                type="button"
                disabled={saving}
                onClick={openNewEditorFromTray}
                title="動画一覧で +6 選択中の動画をそのまま入れた状態で新規シナリオを作成します"
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 shadow-xs hover:bg-emerald-100 disabled:opacity-50"
              >
                <Import className="h-4 w-4" />
                +6 選択中（{trayMovies.length}本）から作成
              </button>
            )}
            <button
              type="button"
              disabled={saving}
              onClick={openNewEditor}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              新規シナリオ作成
            </button>
          </div>
        </div>
      </div>

      {/* Create / Edit Form */}
      {editingId !== null && (
        <form
          onSubmit={(e) => void handleSaveForm(e)}
          className="space-y-4 rounded-xl border border-indigo-200 bg-indigo-50/40 p-5 shadow-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-bold text-slate-900">
              {editingId === 'new' ? '新しい 6 画面シナリオを作成' : 'シナリオを編集'}
            </h4>
            <button
              type="button"
              onClick={closeEditor}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              <X className="h-3.5 w-3.5" />
              閉じる
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <label className="block">
              <span className="text-xs font-semibold text-slate-700">
                シナリオ名 <span className="text-rose-500">*</span>
              </span>
              <input
                type="text"
                required
                maxLength={120}
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder="例: 推しベストシーン 6 選"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-slate-700">メモ（任意）</span>
              <input
                type="text"
                maxLength={500}
                value={descInput}
                onChange={(e) => setDescInput(e.target.value)}
                placeholder="例: 後半の見どころ中心にセット"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-[1fr_auto] md:items-end">
            <div>
              <label className="block">
                <span className="text-xs font-semibold text-slate-700">
                  カテゴリ / タグ（任意・カンマまたはスペース区切り・最大 10 個）
                </span>
                <input
                  type="text"
                  value={tagsInput}
                  onChange={(e) => setTagsInput(e.target.value)}
                  placeholder="例: お気に入り, 推し, 定番"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </label>
              {distinctTags.length > 0 && (
                <div className="mt-1.5 flex flex-wrap items-center gap-1">
                  <span className="text-[10px] font-semibold text-slate-500">既存タグ:</span>
                  {distinctTags.map(({ tag }) => {
                    const active = currentDraftTags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => handleToggleTagInDraft(tag)}
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold transition ${
                          active
                            ? 'bg-indigo-600 text-white'
                            : 'border border-slate-200 bg-white text-slate-600 hover:border-indigo-300 hover:text-indigo-700'
                        }`}
                      >
                        {active ? `✓ ${tag}` : `+ ${tag}`}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-amber-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 shadow-2xs hover:bg-amber-50/50">
              <input
                type="checkbox"
                checked={pinnedInput}
                onChange={(e) => setPinnedInput(e.target.checked)}
                className="h-4 w-4 accent-amber-500"
              />
              <Star
                className={`h-3.5 w-3.5 ${
                  pinnedInput ? 'fill-amber-400 text-amber-500' : 'text-slate-400'
                }`}
              />
              ピン留め（常に先頭表示）
            </label>
          </div>

          {/* Slots */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-700">
                動画スロット（{slots.length} / {MAX_SLOTS} 枠・#1 のみ音声 ON）
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {trayMovies.length > 0 && (
                  <button
                    type="button"
                    onClick={handleAppendTrayMovies}
                    title="動画一覧の画面下 +6 トレイで選んでいる動画を空きスロットへまとめて追加します"
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                  >
                    <Import className="h-3.5 w-3.5" />
                    +6 選択中（{trayMovies.length}本）を追加
                  </button>
                )}
                {slots.length < MAX_SLOTS && (
                  <button
                    type="button"
                    onClick={() => setSlots((prev) => [...prev, createEmptySlot()])}
                    className="inline-flex items-center gap-1 rounded-lg border border-indigo-300 bg-white px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    スロットを追加
                  </button>
                )}
              </div>
            </div>

            {slots.map((slot, idx) => {
              const selectedMovie = resolveMovie(slot.movieId, slot.uid);
              const q = slot.searchQuery.trim().toLowerCase();
              const searchMatches =
                q.length > 0
                  ? allMovies
                      .filter(
                        (m) =>
                          Boolean(m.path) &&
                          (m.title.toLowerCase().includes(q) ||
                            (m.keywords ?? '').toLowerCase().includes(q) ||
                            String(m.id) === q),
                      )
                      .slice(0, 8)
                  : [];
              const maxDuration = Math.max(0, selectedMovie?.duration ?? 0);
              const closestCell = findClosestGridCellIndex(slot.startTimeSeconds, maxDuration);

              return (
                <div
                  key={slot.key}
                  className="space-y-3 rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono text-xs font-bold text-white ${
                          idx === 0 ? 'bg-amber-500' : 'bg-indigo-600'
                        }`}
                      >
                        #{idx + 1}
                        {idx === 0 && <Volume2 className="h-3 w-3" />}
                      </span>
                      <span className="text-xs font-semibold text-slate-700">
                        {idx === 0 ? '左上（音声 ON）' : `スロット ${idx + 1}（ミュート）`}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMoveSlot(idx, -1)}
                        title="前へ移動"
                        className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-50 disabled:opacity-35"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx >= slots.length - 1}
                        onClick={() => handleMoveSlot(idx, 1)}
                        title="後ろへ移動"
                        className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-50 disabled:opacity-35"
                      >
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                      {selectedMovie && slots.length < MAX_SLOTS && (
                        <button
                          type="button"
                          onClick={() => handleDuplicateSlot(idx)}
                          title="同じ動画を別シーン用に次スロットへ複製"
                          className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <CopyPlus className="h-3 w-3" />
                          同動画を複製
                        </button>
                      )}
                      {slots.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveSlot(idx)}
                          title="このスロットを削除"
                          className="rounded border border-rose-200 p-1 text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Movie Search & Selection */}
                  {selectedMovie ? (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        <div className="h-12 w-10 shrink-0 overflow-hidden rounded bg-slate-900">
                          <MiniThumb uid={selectedMovie.uid} title={selectedMovie.title} />
                        </div>
                        <div className="min-w-0">
                          <p className="line-clamp-1 text-xs font-bold text-slate-900">
                            #{selectedMovie.id} {selectedMovie.title}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            再生時間: <span className="font-mono">{formatDuration(selectedMovie.duration)}</span>
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          updateSlot(idx, (prev) => ({
                            ...prev,
                            movieId: null,
                            uid: '',
                            searchQuery: '',
                            pickerOpen: false,
                          }))
                        }
                        className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                      >
                        動画を変更
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {trayMovies.length > 0 && (
                        <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-2">
                          <p className="mb-1.5 text-[11px] font-semibold text-emerald-800">
                            +6 選択中の動画からワンクリック選択：
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {trayMovies.map((tm, tmIdx) => (
                              <button
                                key={tm.id}
                                type="button"
                                onClick={() => {
                                  const startSec =
                                    traySkipIntro && tm.duration != null && tm.duration >= 60
                                      ? Math.floor(tm.duration * 0.2)
                                      : 0;
                                  updateSlot(idx, (prev) => ({
                                    ...prev,
                                    movieId: tm.id,
                                    uid: tm.uid,
                                    startTimeSeconds: startSec,
                                    timeInput: formatScenarioTime(startSec),
                                    searchQuery: '',
                                  }));
                                }}
                                title={tm.title}
                                className="inline-flex max-w-[240px] items-center gap-1.5 rounded-md border border-emerald-300 bg-white px-2 py-1 text-left text-[11px] font-medium text-slate-800 shadow-2xs transition hover:border-indigo-400 hover:bg-indigo-50"
                              >
                                <span className="shrink-0 rounded bg-indigo-600 px-1 font-mono text-[9px] font-bold text-white">
                                  #{tmIdx + 1}
                                </span>
                                <span className="truncate">{tm.title}</span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="relative">
                        <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                        <input
                          type="text"
                          value={slot.searchQuery}
                          onChange={(e) =>
                            updateSlot(idx, (prev) => ({ ...prev, searchQuery: e.target.value }))
                          }
                          placeholder="タイトル・キーワード・ID を入力して動画を検索..."
                          className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pr-3 pl-8 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                        />
                      </div>

                      {q.length > 0 && (
                        <div className="max-h-52 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200 bg-white">
                          {searchMatches.length === 0 ? (
                            <div className="px-3 py-2.5 text-xs text-slate-500">
                              該当する動画が見つかりません。
                            </div>
                          ) : (
                            searchMatches.map((m) => (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() =>
                                  updateSlot(idx, (prev) => ({
                                    ...prev,
                                    movieId: m.id,
                                    uid: m.uid,
                                    searchQuery: '',
                                  }))
                                }
                                className="flex w-full items-center gap-2.5 px-2.5 py-2 text-left transition hover:bg-indigo-50/70"
                              >
                                <div className="h-10 w-8 shrink-0 overflow-hidden rounded bg-slate-900">
                                  <MiniThumb uid={m.uid} title={m.title} />
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="truncate text-xs font-semibold text-slate-900">
                                    #{m.id} {m.title}
                                  </div>
                                  <div className="text-[10px] text-slate-500">
                                    時間: {formatDuration(m.duration)} / 閲覧: {m.accessCount} 回
                                  </div>
                                </div>
                              </button>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Start Time Controls + 3x10 Thumbnail Scene Picker */}
                  {selectedMovie && (
                    <div className="space-y-2.5 border-t border-slate-100 pt-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                          開始位置:
                          <input
                            type="text"
                            value={slot.timeInput}
                            onChange={(e) => {
                              const raw = e.target.value;
                              const parsed = parseScenarioTime(raw);
                              updateSlot(idx, (prev) => ({
                                ...prev,
                                timeInput: raw,
                                startTimeSeconds:
                                  parsed !== null ? parsed : prev.startTimeSeconds,
                              }));
                            }}
                            onBlur={() => {
                              const parsed = parseScenarioTime(slot.timeInput);
                              if (parsed !== null) {
                                updateSlot(idx, (prev) => ({
                                  ...prev,
                                  startTimeSeconds: parsed,
                                  timeInput: formatScenarioTime(parsed),
                                }));
                              }
                            }}
                            placeholder="MM:SS"
                            className="w-24 rounded-md border border-slate-300 bg-white px-2 py-1 font-mono text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                          />
                        </label>

                        <div className="flex flex-wrap items-center gap-1">
                          {[-30, 30, 60].map((delta) => (
                            <button
                              key={delta}
                              type="button"
                              onClick={() => {
                                const nextSec = Math.max(
                                  0,
                                  maxDuration > 0
                                    ? Math.min(maxDuration - 1, slot.startTimeSeconds + delta)
                                    : slot.startTimeSeconds + delta,
                                );
                                updateSlot(idx, (prev) => ({
                                  ...prev,
                                  startTimeSeconds: nextSec,
                                  timeInput: formatScenarioTime(nextSec),
                                }));
                              }}
                              className="rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                            >
                              {delta > 0 ? `+${delta}s` : `${delta}s`}
                            </button>
                          ))}
                        </div>

                        {maxDuration > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              updateSlot(idx, (prev) => ({
                                ...prev,
                                pickerOpen: !prev.pickerOpen,
                              }))
                            }
                            className={`ml-auto inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-semibold transition ${
                              slot.pickerOpen
                                ? 'border-indigo-600 bg-indigo-600 text-white'
                                : 'border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
                            }`}
                          >
                            <Grid3x3 className="h-3.5 w-3.5" />
                            {slot.pickerOpen ? 'サムネ選択を閉じる' : '3×10 サムネからシーンを選ぶ'}
                          </button>
                        )}
                      </div>

                      {maxDuration > 0 && (
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[10px] text-slate-400">00:00</span>
                          <input
                            type="range"
                            min={0}
                            max={Math.max(1, maxDuration - 1)}
                            step={5}
                            value={Math.min(slot.startTimeSeconds, Math.max(1, maxDuration - 1))}
                            onChange={(e) => {
                              const nextSec = Number(e.target.value);
                              updateSlot(idx, (prev) => ({
                                ...prev,
                                startTimeSeconds: nextSec,
                                timeInput: formatScenarioTime(nextSec),
                              }));
                            }}
                            aria-label={`スロット ${idx + 1} の開始位置`}
                            className="h-1.5 flex-1 cursor-pointer accent-indigo-600"
                          />
                          <span className="font-mono text-[10px] text-slate-500">
                            {formatScenarioTime(maxDuration)}
                          </span>
                        </div>
                      )}

                      {/* 3x10 Clickable Thumbnail Grid Scene Picker */}
                      {slot.pickerOpen && maxDuration > 0 && (
                        <div className="space-y-1.5 rounded-lg border border-indigo-200 bg-slate-900 p-2">
                          <p className="text-[11px] text-slate-300">
                            見たいシーンのコマをクリックすると、その時刻が開始位置に自動セットされます：
                          </p>
                          <div className="relative mx-auto max-w-2xl overflow-hidden rounded">
                            <img
                              src={buildThumbnailUrl(selectedMovie.uid)}
                              alt={selectedMovie.title}
                              className="block w-full select-none"
                            />
                            <div className="absolute inset-0 grid grid-cols-3 grid-rows-10">
                              {Array.from({ length: THUMB_GRID_TOTAL_CELLS }, (_, cellIdx) => {
                                const cellSec = estimateGridCellStartTime(cellIdx, maxDuration);
                                const isClosest = closestCell === cellIdx;
                                return (
                                  <button
                                    key={cellIdx}
                                    type="button"
                                    onClick={() =>
                                      updateSlot(idx, (prev) => ({
                                        ...prev,
                                        startTimeSeconds: cellSec,
                                        timeInput: formatScenarioTime(cellSec),
                                        pickerOpen: false,
                                      }))
                                    }
                                    title={`コマ #${cellIdx + 1}（${formatScenarioTime(cellSec)} から開始）`}
                                    className={`group/cell relative flex items-end justify-end border border-white/15 p-1 transition hover:border-amber-400 hover:bg-amber-400/20 ${
                                      isClosest ? 'border-2 border-indigo-400 bg-indigo-500/25' : ''
                                    }`}
                                  >
                                    <span className="rounded bg-black/75 px-1 py-0.2 font-mono text-[9px] font-semibold text-white opacity-75 group-hover/cell:bg-amber-500 group-hover/cell:text-black group-hover/cell:opacity-100">
                                      {formatScenarioTime(cellSec)}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={closeEditor}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              キャンセル
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50"
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              シナリオを保存
            </button>
          </div>
        </form>
      )}

      {/* Saved Scenarios List */}
      {scenarios.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center text-xs text-slate-500">
          <Film className="mx-auto mb-2 h-8 w-8 text-slate-300" />
          <p className="font-semibold text-slate-700">登録されているシナリオはまだありません</p>
          <p className="mt-1">
            上の「新規シナリオ作成」ボタン、または動画一覧の画面下 6 枠トレイの「シナリオ保存」から作成できます。
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Filter & Sort Bar */}
          <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={filterQuery}
                  onChange={(e) => setFilterQuery(e.target.value)}
                  placeholder="シナリオ名・メモ・タグ・動画タイトルで絞り込み..."
                  className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pr-7 pl-8 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
                {filterQuery && (
                  <button
                    type="button"
                    onClick={() => setFilterQuery('')}
                    aria-label="絞り込みをクリア"
                    className="absolute top-1/2 right-2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-semibold text-slate-500">
                  並び替え（★優先）:
                </span>
                <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                  {(
                    [
                      ['order', '登録順'],
                      ['name', '名前順'],
                      ['recent', '最近選んだ順'],
                    ] as const
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setSortMode(mode)}
                      className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                        sortMode === mode
                          ? 'bg-indigo-600 text-white shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {distinctTags.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2">
                <Tag className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                <button
                  type="button"
                  onClick={() => setSelectedTag('')}
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition ${
                    effectiveSelectedTag === ''
                      ? 'bg-indigo-600 text-white'
                      : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  すべて ({scenarios.length})
                </button>
                {distinctTags.map(({ tag, count }) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setSelectedTag((prev) => (prev === tag ? '' : tag))}
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition ${
                      effectiveSelectedTag === tag
                        ? 'bg-indigo-600 text-white'
                        : 'border border-slate-200 bg-white text-slate-600 hover:border-indigo-300 hover:text-indigo-700'
                    }`}
                  >
                    #{tag} ({count})
                  </button>
                ))}
              </div>
            )}
          </div>

          {displayedScenarios.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white px-6 py-10 text-center text-xs text-slate-500">
              条件に一致するシナリオが見つかりませんでした。
            </div>
          ) : (
            displayedScenarios.map((scenario, idx) => {
              const prevSamePin =
                idx > 0 &&
                Boolean(displayedScenarios[idx - 1].pinned) === Boolean(scenario.pinned);
              const nextSamePin =
                idx < displayedScenarios.length - 1 &&
                Boolean(displayedScenarios[idx + 1].pinned) === Boolean(scenario.pinned);

              return (
                <div
                  key={scenario.id}
                  className={`rounded-xl border bg-white p-4 shadow-xs ${
                    scenario.pinned ? 'border-amber-300 bg-amber-50/20' : 'border-slate-200'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleTogglePin(scenario)}
                          title={
                            scenario.pinned
                              ? 'ピン留めを解除'
                              : 'お気に入りピン留め（常に先頭表示）'
                          }
                          aria-label={
                            scenario.pinned
                              ? `${scenario.name} のピン留めを解除`
                              : `${scenario.name} をピン留め`
                          }
                          className={`rounded-md p-1 transition disabled:opacity-40 ${
                            scenario.pinned
                              ? 'text-amber-500 hover:bg-amber-100/70'
                              : 'text-slate-300 hover:bg-slate-100 hover:text-amber-500'
                          }`}
                        >
                          <Star
                            className={`h-4 w-4 ${scenario.pinned ? 'fill-amber-400' : ''}`}
                          />
                        </button>
                        <h4 className="text-sm font-bold text-slate-900">{scenario.name}</h4>
                        <span className="rounded-full bg-indigo-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-indigo-700">
                          {scenario.slots.length} 枠
                        </span>
                        {scenario.tags.map((tag) => (
                          <button
                            key={tag}
                            type="button"
                            onClick={() =>
                              setSelectedTag((prev) => (prev === tag ? '' : tag))
                            }
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold transition ${
                              effectiveSelectedTag === tag
                                ? 'bg-indigo-600 text-white'
                                : 'border border-indigo-200 bg-indigo-50/70 text-indigo-700 hover:bg-indigo-100'
                            }`}
                          >
                            #{tag}
                          </button>
                        ))}
                      </div>
                      {scenario.description && (
                        <p className="mt-0.5 pl-7 text-xs text-slate-500">
                          {scenario.description}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {showVlc && (
                        <>
                          <button
                            type="button"
                            onClick={() => onPlayScenario(scenario)}
                            className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                          >
                            <Play className="h-3.5 w-3.5 fill-current" />
                            6画面再生
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              window.location.href = buildVlcCloseAllUrl();
                            }}
                            title="起動中の VLC ウィンドウをすべて一括終了"
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            全停止
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => openEditEditor(scenario)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        編集
                      </button>
                      {canManualReorder && (
                        <>
                          <button
                            type="button"
                            disabled={saving || !prevSamePin}
                            onClick={() => void handleMoveScenario(idx, -1)}
                            title="上へ移動"
                            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-35"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={saving || !nextSamePin}
                            onClick={() => void handleMoveScenario(idx, 1)}
                            title="下へ移動"
                            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-35"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleDeleteScenario(scenario)}
                        title="削除"
                        className="rounded-lg border border-rose-200 bg-white p-1.5 text-rose-600 hover:bg-rose-50 disabled:opacity-35"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* 6-slot mini preview strip */}
                  <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                    {scenario.slots.map((slot, slotIdx) => {
                      const m = resolveMovie(slot.movieId, slot.uid);
                      return (
                        <div
                          key={`${scenario.id}-${slotIdx}`}
                          title={m ? m.title : `Movie #${slot.movieId}`}
                          className="flex items-center gap-2 overflow-hidden rounded-lg border border-slate-200 bg-slate-50/70 p-1.5"
                        >
                          <div className="relative h-11 w-9 shrink-0 overflow-hidden rounded bg-slate-900">
                            <MiniThumb uid={slot.uid} title={m?.title ?? ''} />
                            <span
                              className={`absolute top-0.5 left-0.5 rounded px-1 font-mono text-[8px] font-bold text-white ${
                                slotIdx === 0 ? 'bg-amber-600/90' : 'bg-indigo-600/90'
                              }`}
                            >
                              #{slotIdx + 1}
                            </span>
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="line-clamp-2 text-[10px] leading-tight font-semibold text-slate-800">
                              {m ? m.title : `(ID:${slot.movieId} 見つかりません)`}
                            </p>
                            <p className="mt-0.5 font-mono text-[10px] font-semibold text-indigo-700">
                              {formatScenarioTime(slot.startTimeSeconds)}〜
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
