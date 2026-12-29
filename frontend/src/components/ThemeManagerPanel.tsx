import { ArrowLeft, Check, Loader2, Palette, RotateCcw, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { adminApi } from '../api/adminApi';
import { ApiError } from '../api/movieApi';
import {
  DEFAULT_UI_THEME,
  UI_THEMES,
  getUiThemeDefinition,
  normalizeUiThemeId,
  type UiThemeDefinition,
  type UiThemeId,
} from '../types/theme';

interface ThemeManagerPanelProps {
  currentTheme: UiThemeId;
  onThemeChanged: (theme: UiThemeId) => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
  onBackToVideos: () => void;
}

function ThemeMiniPreview({ theme }: { theme: UiThemeDefinition }) {
  const { preview, id } = theme;
  const isRetro = id === 'retro90s';
  const isCyber = id === 'cyber';
  const isMidnight = id === 'midnight';

  return (
    <div
      className={`theme-preview-box relative overflow-hidden border p-2.5 ${preview.radiusClass}`}
      style={{
        backgroundColor: preview.pageBg,
        backgroundImage: isCyber
          ? 'linear-gradient(rgba(34,211,238,0.12) 1px, transparent 1px), linear-gradient(90deg, rgba(34,211,238,0.12) 1px, transparent 1px)'
          : isMidnight
            ? 'radial-gradient(circle at 20% 10%, rgba(139,92,246,0.45), transparent 55%), radial-gradient(circle at 85% 90%, rgba(56,189,248,0.35), transparent 55%)'
            : undefined,
        backgroundSize: isCyber ? '12px 12px' : undefined,
        borderColor: preview.borderColor,
      }}
    >
      {/* Mini Header */}
      <div
        className={`flex items-center justify-between px-2 py-1.5 ${preview.radiusClass}`}
        style={{
          backgroundColor: preview.headerBg,
          border: isRetro ? '2px outset #ffffff' : `1px solid ${preview.borderColor}`,
          color: preview.headerText,
        }}
      >
        <div className="flex items-center gap-1.5">
          <span
            className={`inline-block h-2.5 w-2.5 ${isRetro ? '' : 'rounded-xs'}`}
            style={{ backgroundColor: preview.accentBg }}
          />
          <span className="text-[10px] font-bold tracking-tight" style={{ color: preview.headerText }}>
            Media Manager
          </span>
        </div>
        <div className="flex items-center gap-1">
          <span
            className={`px-1.5 py-0.5 text-[8px] font-semibold ${isRetro ? '' : 'rounded-xs'}`}
            style={{ backgroundColor: preview.accentBg, color: preview.accentText }}
          >
            動画
          </span>
          <span
            className="text-[8px]"
            style={{ color: isRetro ? '#e2e8f0' : preview.mutedColor }}
          >
            静止画
          </span>
        </div>
      </div>

      {/* Mini Cards */}
      <div className="mt-2 grid grid-cols-3 gap-1.5">
        {[0, 1, 2].map((idx) => (
          <div
            key={idx}
            className={`overflow-hidden ${isRetro ? '' : 'rounded-md'}`}
            style={{
              backgroundColor: preview.surfaceBg,
              border: isRetro
                ? '2px solid #404040'
                : `1px solid ${idx === 0 && isCyber ? '#e879f9' : preview.borderColor}`,
              boxShadow: isRetro
                ? 'inset 1px 1px 0 #ffffff'
                : isCyber && idx === 0
                  ? '0 0 8px rgba(232,121,249,0.5)'
                  : undefined,
            }}
          >
            <div
              className="h-8 w-full"
              style={{
                background:
                  idx === 0
                    ? `linear-gradient(135deg, ${preview.accentBg}, ${preview.headerBg})`
                    : idx === 1
                      ? 'linear-gradient(135deg, #334155, #0f172a)'
                      : 'linear-gradient(135deg, #475569, #1e293b)',
              }}
            />
            <div className="space-y-1 p-1.5">
              <div
                className="h-1.5 w-4/5 rounded-xs"
                style={{ backgroundColor: preview.textColor, opacity: 0.85 }}
              />
              <div className="flex items-center justify-between">
                <div
                  className="h-1 w-1/2 rounded-xs"
                  style={{ backgroundColor: preview.mutedColor, opacity: 0.7 }}
                />
                <span
                  className={`h-2.5 w-2.5 ${isRetro ? '' : 'rounded-full'}`}
                  style={{ backgroundColor: preview.accentBg }}
                />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ThemeManagerPanel({
  currentTheme,
  onThemeChanged,
  onNotify,
  onBackToVideos,
}: ThemeManagerPanelProps) {
  const [savingThemeId, setSavingThemeId] = useState<UiThemeId | null>(null);
  const activeDef = getUiThemeDefinition(currentTheme);

  const handleSelectTheme = async (targetTheme: UiThemeId) => {
    if (savingThemeId !== null || targetTheme === currentTheme) {
      return;
    }
    const previousTheme = currentTheme;
    setSavingThemeId(targetTheme);
    // Apply optimistically for instant visual fun
    onThemeChanged(targetTheme);

    try {
      const saved = await adminApi.updateUiTheme(targetTheme);
      const confirmed = normalizeUiThemeId(saved.theme);
      onThemeChanged(confirmed);
      const def = getUiThemeDefinition(confirmed);
      onNotify('success', `見た目を「${def.name}」に変更・保存しました（全端末に反映されます）。`);
    } catch (err) {
      onThemeChanged(previousTheme);
      onNotify(
        'error',
        err instanceof ApiError ? err.message : 'テーマ設定の保存に失敗しました。',
      );
    } finally {
      setSavingThemeId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header / Active Theme Summary */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
              <Palette className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                VIEW 見た目（テーマ）切替 — 全 {UI_THEMES.length} パターン
              </h3>
              <p className="text-xs text-slate-500">
                クリックすると即座に画面全体が切り替わり、サーバ（<code>data/ui-theme.json</code>
                ）へ自動保存されます。PC・iPad すべてに反映されます。
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {currentTheme !== DEFAULT_UI_THEME && (
              <button
                type="button"
                disabled={savingThemeId !== null}
                onClick={() => void handleSelectTheme(DEFAULT_UI_THEME)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                元の見た目（クラシック）に戻す
              </button>
            )}
            <button
              type="button"
              onClick={onBackToVideos}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              動画ビューアで見た目を確認
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50/60 px-3.5 py-2.5 text-xs text-indigo-900">
          <Sparkles className="h-4 w-4 shrink-0 text-indigo-600" />
          <span>
            現在の見た目: <strong>{activeDef.name}</strong>（{activeDef.englishName}）
          </span>
        </div>
      </div>

      {/* Theme Grid */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {UI_THEMES.map((theme) => {
          const isSelected = theme.id === currentTheme;
          const isSaving = savingThemeId === theme.id;

          return (
            <button
              key={theme.id}
              type="button"
              disabled={savingThemeId !== null}
              onClick={() => void handleSelectTheme(theme.id)}
              className={`group flex flex-col rounded-xl border p-4 text-left shadow-xs transition ${
                isSelected
                  ? 'border-indigo-600 bg-indigo-50/40 ring-2 ring-indigo-500/30'
                  : 'border-slate-200 bg-white hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-md'
              } disabled:cursor-wait`}
            >
              <ThemeMiniPreview theme={theme} />

              <div className="mt-3 flex items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-bold text-slate-900">{theme.name}</span>
                    <span className="rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                      {theme.badge}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] font-mono text-slate-400">
                    {theme.englishName}
                  </p>
                </div>

                {isSaving ? (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    保存中
                  </span>
                ) : isSelected ? (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white">
                    <Check className="h-3 w-3" />
                    適用中
                  </span>
                ) : (
                  <span className="shrink-0 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-600 group-hover:border-indigo-300 group-hover:text-indigo-700">
                    切り替える
                  </span>
                )}
              </div>

              <p className="mt-2 text-xs leading-relaxed text-slate-600">{theme.description}</p>
            </button>
          );
        })}
      </div>
    </div>
  );
}
