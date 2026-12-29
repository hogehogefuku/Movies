import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ArrowUpToLine,
  Code2,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Search,
  Tag,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { adminApi } from '../api/adminApi';
import { ApiError } from '../api/movieApi';
import type { SearchPreset } from '../types/movie';

const ALWAYS_VISIBLE_COUNT = 14;

interface EditablePreset {
  key: string;
  label: string;
  value: string;
}

interface SearchPresetEditorProps {
  onNotify: (type: 'success' | 'error', message: string) => void;
  onPresetsUpdated: (presets: SearchPreset[]) => void;
}

let keyCounter = 0;
function nextRowKey(): string {
  keyCounter += 1;
  return `preset-${keyCounter}`;
}

function toEditable(items: SearchPreset[]): EditablePreset[] {
  return items.map((item) => ({
    key: nextRowKey(),
    label: item.label,
    value: item.value,
  }));
}

function toPlain(items: EditablePreset[]): SearchPreset[] {
  return items.map(({ label, value }) => ({ label, value }));
}

export function SearchPresetEditor({ onNotify, onPresetsUpdated }: SearchPresetEditorProps) {
  const [savedItems, setSavedItems] = useState<SearchPreset[]>([]);
  const [rows, setRows] = useState<EditablePreset[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Add form
  const [newLabel, setNewLabel] = useState('');
  const [newValue, setNewValue] = useState('');

  // Quick filter
  const [filterQuery, setFilterQuery] = useState('');

  // Bulk JSON editor
  const [jsonText, setJsonText] = useState('');
  const [jsonError, setJsonError] = useState<string | null>(null);

  const loadPresets = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const items = await adminApi.getSearchPresets();
      setSavedItems(items);
      setRows(toEditable(items));
      setJsonText(JSON.stringify(items, null, 2));
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : '検索 TIPS の読み込みに失敗しました。');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPresets();
  }, [loadPresets]);

  const isDirty = useMemo(() => {
    if (rows.length !== savedItems.length) {
      return true;
    }
    return rows.some(
      (row, idx) => row.label !== savedItems[idx].label || row.value !== savedItems[idx].value,
    );
  }, [rows, savedItems]);

  const filteredIndexedRows = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    return rows
      .map((row, index) => ({ row, index }))
      .filter(({ row }) => {
        if (!q) {
          return true;
        }
        return row.label.toLowerCase().includes(q) || row.value.toLowerCase().includes(q);
      });
  }, [rows, filterQuery]);

  const handleAdd = (position: 'top' | 'bottom') => {
    const label = newLabel.trim();
    const value = (newValue.trim() || label).trim();
    if (!label) {
      onNotify('error', '表示名（ラベル）を入力してください。');
      return;
    }
    const created: EditablePreset = { key: nextRowKey(), label, value };
    setRows((prev) => (position === 'top' ? [created, ...prev] : [...prev, created]));
    setNewLabel('');
    setNewValue('');
  };

  const handleAddFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    handleAdd('top');
  };

  const handleUpdateField = (index: number, field: 'label' | 'value', nextVal: string) => {
    setRows((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, [field]: nextVal } : item)),
    );
  };

  const handleMove = (index: number, direction: 'top' | 'up' | 'down') => {
    setRows((prev) => {
      if (index < 0 || index >= prev.length) {
        return prev;
      }
      const next = [...prev];
      if (direction === 'top' && index > 0) {
        const [item] = next.splice(index, 1);
        next.unshift(item);
      } else if (direction === 'up' && index > 0) {
        [next[index - 1], next[index]] = [next[index], next[index - 1]];
      } else if (direction === 'down' && index < next.length - 1) {
        [next[index + 1], next[index]] = [next[index], next[index + 1]];
      }
      return next;
    });
  };

  const handleDelete = (index: number) => {
    setRows((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleRevert = () => {
    setRows(toEditable(savedItems));
    setJsonText(JSON.stringify(savedItems, null, 2));
    setJsonError(null);
  };

  const handleSave = async () => {
    const cleaned: SearchPreset[] = [];
    for (let i = 0; i < rows.length; i += 1) {
      const label = rows[i].label.trim();
      const value = rows[i].value.trim();
      if (!label || !value) {
        onNotify('error', `${i + 1} 行目の表示名または検索キーワードが空です。`);
        return;
      }
      cleaned.push({ label, value });
    }

    setSaving(true);
    try {
      const saved = await adminApi.updateSearchPresets(cleaned);
      setSavedItems(saved);
      setRows(toEditable(saved));
      setJsonText(JSON.stringify(saved, null, 2));
      setJsonError(null);
      onPresetsUpdated(saved);
      onNotify('success', `検索 TIPS（${saved.length} 件）を保存しました。動画画面に即反映されます。`);
    } catch (err) {
      onNotify('error', err instanceof ApiError ? err.message : '検索 TIPS の保存に失敗しました。');
    } finally {
      setSaving(false);
    }
  };

  const handleApplyJson = () => {
    setJsonError(null);
    try {
      const parsed = JSON.parse(jsonText) as unknown;
      if (!Array.isArray(parsed)) {
        setJsonError('JSON は [{ "label": "...", "value": "..." }, ...] の配列形式で指定してください。');
        return;
      }
      const nextItems: SearchPreset[] = [];
      for (let i = 0; i < parsed.length; i += 1) {
        const entry = parsed[i] as Record<string, unknown>;
        if (
          !entry ||
          typeof entry.label !== 'string' ||
          typeof entry.value !== 'string' ||
          !entry.label.trim() ||
          !entry.value.trim()
        ) {
          setJsonError(`${i + 1} 番目の要素に有効な label / value がありません。`);
          return;
        }
        nextItems.push({ label: entry.label.trim(), value: entry.value.trim() });
      }
      setRows(toEditable(nextItems));
      onNotify('success', `JSON から ${nextItems.length} 件を読み込みました。「変更を保存」で確定してください。`);
    } catch {
      setJsonError('JSON の構文エラーがあります。カンマや引用符を確認してください。');
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white py-16 text-xs text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
        検索 TIPS を読み込み中...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {loadError && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {loadError}
        </div>
      )}

      {/* Unsaved changes bar */}
      {isDirty && (
        <div className="sticky top-16 z-20 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 shadow-sm">
          <span className="text-xs font-semibold text-amber-900">
            未保存の変更があります（現在 {rows.length} 件）。保存すると動画画面にすぐ反映されます。
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={handleRevert}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              元に戻す
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50"
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              変更を保存
            </button>
          </div>
        </div>
      )}

      {/* Add new preset form */}
      <form
        onSubmit={handleAddFormSubmit}
        className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Tag className="h-4 w-4 text-indigo-600" />
            新しい検索 TIPS を追加
          </div>
          <span className="text-[11px] text-slate-500">
            先頭 {ALWAYS_VISIBLE_COUNT} 件は動画画面で最初から表示されます（残りは「全表示」内）
          </span>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="md:col-span-4">
            <label htmlFor="preset-new-label" className="block text-xs font-semibold text-slate-700">
              表示名（ボタンの文字）
            </label>
            <input
              id="preset-new-label"
              type="text"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder="例: 青木美空"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div className="md:col-span-5">
            <label htmlFor="preset-new-value" className="block text-xs font-semibold text-slate-700">
              検索キーワード（空なら表示名と同じ・OR は <code>||</code>）
            </label>
            <input
              id="preset-new-value"
              type="text"
              value={newValue}
              onChange={(e) => setNewValue(e.target.value)}
              placeholder="例: 青木美空||平山こずえ（空欄可）"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div className="flex items-end gap-2 md:col-span-3">
            <button
              type="submit"
              className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Plus className="h-3.5 w-3.5" />
              先頭に追加
            </button>
            <button
              type="button"
              onClick={() => handleAdd('bottom')}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              末尾へ
            </button>
          </div>
        </div>
      </form>

      {/* Editable list */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div className="text-sm font-bold text-slate-900">
            登録済み検索 TIPS（{rows.length} 件）
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={filterQuery}
                onChange={(e) => setFilterQuery(e.target.value)}
                placeholder="一覧を絞り込み..."
                className="w-48 rounded-lg border border-slate-300 py-1.5 pr-3 pl-8 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <button
              type="button"
              disabled={!isDirty || saving}
              onClick={() => void handleSave()}
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-40"
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              保存
            </button>
          </div>
        </div>

        <div className="mt-3 max-h-[540px] divide-y divide-slate-100 overflow-y-auto pr-1">
          {filteredIndexedRows.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              該当する検索 TIPS がありません。
            </div>
          ) : (
            filteredIndexedRows.map(({ row, index }) => (
              <div
                key={row.key}
                className="flex flex-col gap-2 py-2.5 sm:flex-row sm:items-center"
              >
                <div className="flex w-20 shrink-0 items-center gap-1.5 text-[11px] text-slate-500">
                  <span className="font-mono">{index + 1}.</span>
                  {index < ALWAYS_VISIBLE_COUNT && (
                    <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                      常時
                    </span>
                  )}
                </div>

                <input
                  type="text"
                  aria-label={`表示名 ${index + 1}`}
                  value={row.label}
                  onChange={(e) => handleUpdateField(index, 'label', e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none sm:w-44"
                />

                <input
                  type="text"
                  aria-label={`検索キーワード ${index + 1}`}
                  value={row.value}
                  onChange={(e) => handleUpdateField(index, 'value', e.target.value)}
                  className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none"
                />

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    disabled={index === 0}
                    onClick={() => handleMove(index, 'top')}
                    title="最上位へ移動"
                    className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                  >
                    <ArrowUpToLine className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={index === 0}
                    onClick={() => handleMove(index, 'up')}
                    title="1つ上へ移動"
                    className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={index === rows.length - 1}
                    onClick={() => handleMove(index, 'down')}
                    title="1つ下へ移動"
                    className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(index)}
                    title="削除"
                    className="rounded-md border border-rose-200 bg-rose-50 p-1.5 text-rose-600 hover:bg-rose-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Collapsible bulk JSON editor */}
      <details
        className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
        onToggle={(e) => {
          if ((e.currentTarget as HTMLDetailsElement).open) {
            setJsonText(JSON.stringify(toPlain(rows), null, 2));
            setJsonError(null);
          }
        }}
      >
        <summary className="flex cursor-pointer items-center gap-2 text-xs font-bold text-slate-700">
          <Code2 className="h-4 w-4 text-slate-500" />
          JSON で一括編集・エクスポート（上級者向け）
        </summary>
        <div className="mt-3 space-y-2">
          <textarea
            rows={10}
            value={jsonText}
            onChange={(e) => setJsonText(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-slate-900 p-3 font-mono text-[11px] text-slate-100 focus:border-indigo-500 focus:outline-none"
          />
          {jsonError && <div className="text-xs text-rose-600">{jsonError}</div>}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleApplyJson}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              JSON を一覧へ反映
            </button>
          </div>
        </div>
      </details>
    </div>
  );
}
