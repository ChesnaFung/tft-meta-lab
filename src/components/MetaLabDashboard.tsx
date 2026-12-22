"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  Copy,
  Check,
  Database,
  Filter,
  FlaskConical,
  RefreshCw,
  Search,
  Sliders,
  Sparkles,
  Trophy,
  ShieldCheck,
  Flame,
  AlertTriangle,
  X,
  Swords,
  KeyRound,
  Microscope,
  LayoutGrid,
  GitCompareArrows,
  Anvil,
  Pin,
} from "lucide-react";
import {
  CompositionStat,
  ExplorerFilterInput,
  MetaApiResponse,
  PatreonAuthStatus,
  WeightConfig,
} from "@/types/meta";
import DataScienceDrawer from "@/components/DataScienceDrawer";
import CompItemDrawer from "@/components/CompItemDrawer";
import GlobalItemsPanel from "@/components/GlobalItemsPanel";
import AdvancedExplorerPanel from "@/components/AdvancedExplorerPanel";
import PatchComparePanel from "@/components/PatchComparePanel";
import SlamAdvisorPanel from "@/components/SlamAdvisorPanel";
import MetaScatterChart, {
  ScoredComposition,
  classifyQuadrant,
} from "@/components/MetaScatterChart";

interface MetaLabDashboardProps {
  initialData: MetaApiResponse;
}

type MainTab = "comps" | "slam" | "items" | "explorer" | "compare";
type PresetKey = "balanced" | "top4" | "win" | "custom";

const PRESET_CONFIGS: Record<
  Exclude<PresetKey, "custom">,
  { label: string; desc: string; weights: WeightConfig }
> = {
  top4: {
    label: "穩四上分模式",
    desc: "側重前四保底與修正名次，穩定爬分首選",
    weights: { place: 45, top4: 50, win: 5 },
  },
  win: {
    label: "衝榜吃雞模式",
    desc: "大幅提高吃雞上限權重，鎖定高上限登頂陣",
    weights: { place: 25, top4: 15, win: 60 },
  },
  balanced: {
    label: "均衡模式",
    desc: "兼顧貝氏修正名次、前四率與吃雞上限",
    weights: { place: 40, top4: 35, win: 25 },
  },
};

function getTierBadge(score: number): {
  tier: "S" | "A" | "B" | "C";
  cls: string;
} {
  if (score >= 78) {
    return {
      tier: "S",
      cls: "bg-gradient-to-br from-cyan-400 to-emerald-400 text-slate-950 shadow-sm shadow-cyan-500/30",
    };
  }
  if (score >= 62) {
    return {
      tier: "A",
      cls: "bg-sky-500/25 text-sky-200 ring-1 ring-sky-400/50",
    };
  }
  if (score >= 44) {
    return {
      tier: "B",
      cls: "bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/40",
    };
  }
  return {
    tier: "C",
    cls: "bg-slate-700/60 text-slate-300 ring-1 ring-slate-600",
  };
}

function getMedian(vals: number[]): number {
  if (vals.length === 0) return 0;
  const s = [...vals].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 !== 0 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export default function MetaLabDashboard({
  initialData,
}: MetaLabDashboardProps) {
  const [activeTab, setActiveTab] = useState<MainTab>("comps");
  const [metaData, setMetaData] = useState<MetaApiResponse>(initialData);
  const [weights, setWeights] = useState<WeightConfig>(
    PRESET_CONFIGS.balanced.weights
  );
  const [activePreset, setActivePreset] = useState<PresetKey>("balanced");
  const [noSpatMode, setNoSpatMode] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [minPlayCount, setMinPlayCount] = useState<number>(100);
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [selectedCompForItems, setSelectedCompForItems] =
    useState<CompositionStat | null>(null);
  const [pinnedCompIds, setPinnedCompIds] = useState<string[]>([]);
  const [explorerSeedFilters, setExplorerSeedFilters] = useState<
    ExplorerFilterInput[] | null
  >(null);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem("tft_pinned_comps_v1");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setPinnedCompIds(parsed.slice(0, 4));
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const togglePinComp = useCallback((compId: string) => {
    setPinnedCompIds((prev) => {
      let next: string[];
      if (prev.includes(compId)) {
        next = prev.filter((id) => id !== compId);
      } else {
        next = [...prev, compId].slice(-4); // 最多釘選 4 套備選陣
      }
      try {
        window.localStorage.setItem("tft_pinned_comps_v1", JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const pinnedComps = useMemo(() => {
    if (pinnedCompIds.length === 0) return [];
    const byId = new Map(metaData.compositions.map((c) => [c.comp_id, c]));
    return pinnedCompIds
      .map((id) => byId.get(id))
      .filter((c): c is CompositionStat => Boolean(c));
  }, [pinnedCompIds, metaData.compositions]);

  const [patreonStatus, setPatreonStatus] = useState<PatreonAuthStatus>({
    connected: false,
    has_storage_state: false,
    tier: null,
    updated_at: null,
    message: "尚未連結 Patreon 帳號",
  });
  const [isAuthenticatingPatreon, setIsAuthenticatingPatreon] =
    useState<boolean>(false);

  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [isLoadingSource, setIsLoadingSource] = useState<boolean>(false);
  const [statusToast, setStatusToast] = useState<string | null>(null);
  const [statusLink, setStatusLink] = useState<{
    label: string;
    href: string;
  } | null>(null);
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null);

  // 初始化讀取本地 Patreon 授權狀態
  useEffect(() => {
    fetch("/api/patreon", { cache: "no-store" })
      .then((r) => r.json())
      .then((st) => {
        if (st && typeof st.connected === "boolean") {
          setPatreonStatus(st);
        }
      })
      .catch(() => {});
  }, []);

  const handleConnectPatreon = async () => {
    setIsAuthenticatingPatreon(true);
    setStatusToast(
      "🔐 已在本機開啟 Chrome 視窗前往 tactics.tools/patreon，請點擊『CONNECT WITH PATREON』完成登入..."
    );
    try {
      const res = await fetch("/api/patreon", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "login" }),
      });
      const json = await res.json();
      setPatreonStatus(json);
      if (json.connected) {
        setStatusToast(
          `✅ Patreon 連結成功（方案：${json.tier || "Patron"}）！已解鎖進階無限條件查詢。`
        );
      } else {
        setStatusToast(
          `⚠️ ${json.message || "瀏覽器視窗已關閉，尚未偵測到有效 Patreon 訂閱標記。你仍可免費使用 1–3 條件查詢。"}`
        );
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "開啟登入視窗失敗";
      setStatusToast(`❌ ${msg}`);
    } finally {
      setIsAuthenticatingPatreon(false);
    }
  };

  const handleLogoutPatreon = async () => {
    try {
      const res = await fetch("/api/patreon", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "logout" }),
      });
      const json = await res.json();
      setPatreonStatus(json);
      setStatusToast("已清除本機保存的 Patreon Session 狀態。");
    } catch {
      setStatusToast("清除 Patreon 狀態時發生錯誤。");
    }
  };

  // 正規化權重比例
  const normalizedWeights = useMemo(() => {
    const sum = weights.place + weights.top4 + weights.win;
    if (sum <= 0) {
      return { place: 1 / 3, top4: 1 / 3, win: 1 / 3 };
    }
    return {
      place: weights.place / sum,
      top4: weights.top4 / sum,
      win: weights.win / sum,
    };
  }, [weights]);

  // 切換真實 SQLite / Mock Data / 指定日期快照
  const fetchMetaSource = useCallback(
    async (opts: { mock?: boolean; date?: string }) => {
      setIsLoadingSource(true);
      try {
        const params = new URLSearchParams();
        if (opts.mock) params.set("mode", "mock");
        if (opts.date) params.set("date", opts.date);
        const res = await fetch(`/api/meta?${params.toString()}`, {
          cache: "no-store",
        });
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.error || "載入數據失敗");
        }
        setMetaData(json);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "載入數據發生錯誤";
        setStatusToast(`❌ ${msg}`);
      } finally {
        setIsLoadingSource(false);
      }
    },
    []
  );

  // 一鍵更新最新陣容與裝備數據（本機執行 Python / Vercel 觸發 GitHub Actions）
  const handleOneClickRefresh = async () => {
    setIsRefreshing(true);
    setStatusLink(null);
    setStatusToast(
      "⏳ 正在啟動數據更新（本機執行 Playwright 抓取，或在 Vercel 觸發 GitHub Actions 雲端更新）..."
    );
    try {
      const res = await fetch("/api/refresh", { method: "POST" });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        if (json.actionsUrl) {
          setStatusLink({
            label: "前往 GitHub Actions ↗",
            href: json.actionsUrl,
          });
        }
        throw new Error(json.error || "更新失敗");
      }

      if (json.mode === "github_actions") {
        setStatusToast(
          json.message ||
            "🚀 已觸發 GitHub Actions 雲端抓取任務！約 1–2 分鐘後自動觸發 Vercel 重新部署。"
        );
        const targetUrl = json.runUrl || json.actionsUrl;
        if (targetUrl) {
          setStatusLink({
            label: json.runUrl ? "查看本次執行日誌 ↗" : "查看 Actions 執行進度 ↗",
            href: targetUrl,
          });
        }
        return;
      }

      await fetchMetaSource({ mock: false });
      setStatusToast("✅ 已成功更新最新 Meta 陣容與裝備數據庫！");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "更新腳本執行失敗";
      setStatusToast(`❌ 更新失敗：${msg}`);
    } finally {
      setIsRefreshing(false);
    }
  };

  const applyPreset = (key: Exclude<PresetKey, "custom">) => {
    setWeights(PRESET_CONFIGS[key].weights);
    setActivePreset(key);
  };

  const updateSingleWeight = (field: keyof WeightConfig, val: number) => {
    setWeights((prev) => ({ ...prev, [field]: val }));
    setActivePreset("custom");
  };

  const handleCopyPlannerCode = async (
    e: React.MouseEvent,
    compId: string,
    code: string
  ) => {
    e.stopPropagation();
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCodeId(compId);
      setTimeout(() => setCopiedCodeId(null), 1800);
    } catch {
      setStatusToast(`陣容代碼：${code}`);
    }
  };

  // 從陣容出裝抽屜或全服裝備反查器一鍵帶入 Explorer 深度查詢
  const jumpToExplorerWithUnit = (unitId: string) => {
    setSelectedCompForItems(null);
    setExplorerSeedFilters([
      { type: "unit", id: unitId, star: 0, exclude: false },
    ]);
    setActiveTab("explorer");
  };

  const jumpToExplorerWithUnitAndItem = (unitId: string, itemId: string) => {
    setExplorerSeedFilters([
      { type: "unit", id: unitId, star: 0, exclude: false },
      { type: "item", id: itemId, unit_id: unitId, exclude: false },
    ]);
    setActiveTab("explorer");
  };

  const popularTraits = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of metaData.compositions) {
      for (const t of c.core_traits) {
        counts.set(t, (counts.get(t) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([name]) => name);
  }, [metaData.compositions]);

  // 即時過濾 + 動態權重重算（支援切換「排除轉職紋章虛高 noSpatMode」）
  const filteredAndScoredComps: ScoredComposition[] = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const filtered = metaData.compositions.filter((comp) => {
      if (comp.play_count < minPlayCount) return false;
      if (!q) return true;
      return comp.search_text.toLowerCase().includes(q);
    });

    const scored = filtered.map((comp) => {
      const placeScoreToUse = noSpatMode
        ? comp.score_place_no_spat
        : comp.score_place;
      const effectiveAdjPlace = noSpatMode
        ? comp.adj_place_no_spat
        : comp.adj_avg_place;

      const rawScore =
        normalizedWeights.place * placeScoreToUse +
        normalizedWeights.top4 * comp.score_top4 +
        normalizedWeights.win * comp.score_win;
      const customScore = Number(rawScore.toFixed(1));
      const { tier } = getTierBadge(customScore);
      return {
        ...comp,
        adj_avg_place: effectiveAdjPlace,
        custom_score: customScore,
        tier,
        rank: 0,
      };
    });

    scored.sort((a, b) => {
      if (b.custom_score !== a.custom_score) {
        return b.custom_score - a.custom_score;
      }
      return a.adj_avg_place - b.adj_avg_place;
    });

    return scored.map((item, index) => ({
      ...item,
      rank: index + 1,
    }));
  }, [
    metaData.compositions,
    minPlayCount,
    searchQuery,
    normalizedWeights,
    noSpatMode,
  ]);

  const { medTop4, medWin } = useMemo(() => {
    return {
      medTop4: getMedian(filteredAndScoredComps.map((c) => c.top4_rate)),
      medWin: getMedian(filteredAndScoredComps.map((c) => c.win_rate)),
    };
  }, [filteredAndScoredComps]);

  const summaryStats = useMemo(() => {
    if (filteredAndScoredComps.length === 0) return null;
    const topRanked = filteredAndScoredComps[0];
    const bestTop4 = [...filteredAndScoredComps].sort(
      (a, b) => b.top4_rate - a.top4_rate
    )[0];
    const bestWin = [...filteredAndScoredComps].sort(
      (a, b) => b.win_rate - a.win_rate
    )[0];
    return { topRanked, bestTop4, bestWin };
  }, [filteredAndScoredComps]);

  const activeSnapMeta = metaData.available_snapshots.find(
    (s) => s.snapshot_date === metaData.active_date
  );
  const currentPatch =
    activeSnapMeta?.patch || metaData.compositions[0]?.patch || "最新";

  return (
    <div className="min-h-screen bg-[#090d16] pb-16 text-slate-100">
      {/* 頂部導航列 */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-[#0b101d]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          {/* 左側品牌與版本 */}
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-500/20 to-amber-500/20 text-cyan-400 ring-1 ring-cyan-400/40">
              <FlaskConical className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-extrabold tracking-tight text-white sm:text-xl">
                  TFT Meta Lab
                </h1>
                <span className="rounded-md border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-xs font-semibold text-amber-300">
                  Patch {currentPatch}
                </span>
                <span
                  className={`rounded-md border px-2 py-0.5 text-xs font-medium ${
                    metaData.is_mock
                      ? "border-amber-500/50 bg-amber-500/20 text-amber-200"
                      : "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                  }`}
                >
                  {metaData.is_mock
                    ? "範例數據 (Mock Data)"
                    : "真實數據庫 (SQLite)"}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                聯盟戰棋本地數據分析與實戰裝備秒查實驗室 · 貝氏平滑修正
              </p>
            </div>
          </div>

          {/* 右側工具列 */}
          <div className="flex flex-wrap items-center gap-2">
            {!metaData.is_mock && metaData.available_snapshots.length > 0 && (
              <div className="flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-300">
                <Database className="h-3.5 w-3.5 text-cyan-400" />
                <span>快照：</span>
                <select
                  value={metaData.active_date}
                  onChange={(e) =>
                    fetchMetaSource({ mock: false, date: e.target.value })
                  }
                  disabled={isLoadingSource}
                  className="bg-transparent font-mono text-xs font-semibold text-white focus:outline-none"
                  aria-label="選擇快照日期"
                >
                  {metaData.available_snapshots.map((snap) => (
                    <option
                      key={snap.snapshot_date}
                      value={snap.snapshot_date}
                      className="bg-slate-900 text-white"
                    >
                      {snap.snapshot_date} ({snap.comp_count} 陣容)
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Patreon 狀態快捷徽章 */}
            <button
              type="button"
              onClick={() => setActiveTab("explorer")}
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                patreonStatus.connected
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                  : "border-indigo-500/40 bg-indigo-500/10 text-indigo-300 hover:bg-indigo-500/20"
              }`}
              title={patreonStatus.message}
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>
                {patreonStatus.connected
                  ? `Patreon: ${patreonStatus.tier || "已授權"}`
                  : "Patreon 授權"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => fetchMetaSource({ mock: !metaData.is_mock })}
              disabled={isLoadingSource}
              className="rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800"
            >
              {metaData.is_mock ? "切回真實 SQLite 數據" : "預覽多日對比範例"}
            </button>

            <button
              type="button"
              onClick={handleOneClickRefresh}
              disabled={isRefreshing}
              className="flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-300 transition hover:bg-cyan-500/25 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`}
              />
              <span>{isRefreshing ? "更新中..." : "一鍵更新數據"}</span>
            </button>

            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              data-testid="open-classroom-btn"
              className="flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-cyan-500 to-teal-400 px-3.5 py-1.5 text-xs font-bold text-slate-950 shadow-md shadow-cyan-500/20 transition hover:brightness-110"
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span>數據指標小教室</span>
            </button>
          </div>
        </div>

        {/* 三大核心功能分頁導航列 */}
        <div className="mx-auto flex max-w-7xl gap-2 overflow-x-auto px-4 pb-2.5 sm:px-6">
          <button
            type="button"
            data-testid="tab-comps"
            onClick={() => setActiveTab("comps")}
            className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
              activeTab === "comps"
                ? "bg-cyan-500/20 text-cyan-300 ring-1 ring-cyan-400/50"
                : "text-slate-400 hover:bg-slate-800/60 hover:text-slate-200"
            }`}
          >
            <LayoutGrid className="h-4 w-4" />
            <span>陣容 Meta 排行 & 點擊查主 C 出裝</span>
          </button>

          <button
            type="button"
            data-testid="tab-slam"
            onClick={() => setActiveTab("slam")}
            className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
              activeTab === "slam"
                ? "bg-orange-500/20 text-orange-300 ring-1 ring-orange-400/50"
                : "text-slate-400 hover:bg-slate-800/60 hover:text-slate-200"
            }`}
          >
            <Anvil className="h-4 w-4" />
            <span>散件選陣決策器</span>
          </button>

          <button
            type="button"
            data-testid="tab-items"
            onClick={() => setActiveTab("items")}
            className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
              activeTab === "items"
                ? "bg-amber-500/20 text-amber-300 ring-1 ring-amber-400/50"
                : "text-slate-400 hover:bg-slate-800/60 hover:text-slate-200"
            }`}
          >
            <Swords className="h-4 w-4" />
            <span>
              神器 / 轉職 / 成裝反查器 ({metaData.global_items.length})
            </span>
          </button>

          <button
            type="button"
            data-testid="tab-explorer"
            onClick={() => setActiveTab("explorer")}
            className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
              activeTab === "explorer"
                ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/50"
                : "text-slate-400 hover:bg-slate-800/60 hover:text-slate-200"
            }`}
          >
            <Microscope className="h-4 w-4" />
            <span>多條件 Explorer 探索器 (Patreon 進階支援)</span>
          </button>

          <button
            type="button"
            data-testid="tab-compare"
            onClick={() => setActiveTab("compare")}
            className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
              activeTab === "compare"
                ? "bg-indigo-500/20 text-indigo-300 ring-1 ring-indigo-400/50"
                : "text-slate-400 hover:bg-slate-800/60 hover:text-slate-200"
            }`}
          >
            <GitCompareArrows className="h-4 w-4" />
            <span>雙版本對比 & 公告歸因</span>
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 pt-6 sm:px-6">
        {/* 狀態通知列 */}
        {statusToast && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-cyan-500/40 bg-cyan-950/40 px-4 py-2.5 text-xs text-cyan-200">
            <span className="flex-1 leading-relaxed">{statusToast}</span>
            <div className="flex items-center gap-2">
              {statusLink && (
                <a
                  href={statusLink.href}
                  target="_blank"
                  rel="noreferrer"
                  className="shrink-0 rounded-lg border border-cyan-400/50 bg-cyan-500/20 px-2.5 py-1 font-semibold text-cyan-100 transition hover:bg-cyan-500/35"
                >
                  {statusLink.label}
                </a>
              )}
              <button
                onClick={() => {
                  setStatusToast(null);
                  setStatusLink(null);
                }}
                className="rounded p-1 text-cyan-300 hover:bg-cyan-900/50"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* 範例數據隔離警示橫幅 */}
        {metaData.is_mock && (
          <div className="flex flex-col justify-between gap-3 rounded-xl border border-amber-500/50 bg-amber-950/30 p-4 text-xs text-amber-200 sm:flex-row sm:items-center">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <div>
                <div className="font-bold text-amber-300">
                  ⚠️ 當前正在檢視「範例數據（Mock Data）」
                </div>
                <p className="mt-0.5 text-amber-200/80">
                  {metaData.banner_label}。正式數據庫{" "}
                  <code className="rounded bg-amber-900/50 px-1">
                    data/tft_meta.db
                  </code>{" "}
                  僅保存 100% 真實抓取數據。
                </p>
              </div>
            </div>
            <button
              onClick={() => fetchMetaSource({ mock: false })}
              className="shrink-0 rounded-lg bg-amber-400 px-3 py-1.5 font-bold text-slate-950 transition hover:bg-amber-300"
            >
              立即返回真實數據庫
            </button>
          </div>
        )}

        {/* 本局備選釘選列（Watchlist Bar：最多釘選 4 套，方便雙螢幕或切視窗秒看） */}
        {pinnedComps.length > 0 && (
          <section className="rounded-2xl border border-amber-500/30 bg-[#111728]/95 px-4 py-3 shadow-md">
            <div className="mb-2 flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5 font-bold text-amber-300">
                <Pin className="h-3.5 w-3.5" />
                <span>本局備選陣（{pinnedComps.length}/4）</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPinnedCompIds([]);
                  try {
                    window.localStorage.removeItem("tft_pinned_comps_v1");
                  } catch {
                    // ignore
                  }
                }}
                className="text-[11px] text-slate-400 transition hover:text-rose-300"
              >
                全部清空
              </button>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {pinnedComps.map((pc) => {
                const carry =
                  pc.champion_previews?.find((u) => u.is_carry && u.unit_icon) ||
                  pc.champion_previews?.find((u) => u.unit_icon);
                return (
                  <div
                    key={pc.comp_id}
                    onClick={() => setSelectedCompForItems(pc)}
                    className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#0b101c] px-2.5 py-2 text-xs transition hover:border-amber-400/50"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      {carry?.unit_icon && (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={carry.unit_icon}
                          alt={carry.unit_name}
                          className="h-8 w-8 shrink-0 rounded-lg object-cover ring-1 ring-amber-400/80"
                        />
                      )}
                      <div className="min-w-0">
                        <div className="truncate font-bold text-white">
                          {pc.comp_name}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1">
                          {(carry?.top_items || []).slice(0, 3).map((it) => (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img
                              key={it.item_id}
                              src={it.item_icon}
                              alt={it.item_name}
                              title={it.item_name}
                              className="h-4 w-4 rounded-sm"
                            />
                          ))}
                          <span className="ml-1 font-mono text-[10px] font-semibold text-emerald-300">
                            {pc.adj_avg_place.toFixed(2)}
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {pc.team_planner_code && (
                        <button
                          type="button"
                          onClick={(e) =>
                            handleCopyPlannerCode(
                              e,
                              pc.comp_id,
                              pc.team_planner_code
                            )
                          }
                          className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-cyan-300"
                          title="複製陣容碼"
                        >
                          {copiedCodeId === pc.comp_id ? (
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          togglePinComp(pc.comp_id);
                        }}
                        className="rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-rose-400"
                        title="移除釘選"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* 分頁：散件選陣與合裝決策器 */}
        {activeTab === "slam" && (
          <SlamAdvisorPanel
            compositions={metaData.compositions}
            pinnedCompIds={pinnedCompIds}
            onTogglePinComp={togglePinComp}
            onSelectComp={setSelectedCompForItems}
          />
        )}

        {/* 分頁二：全服 136 件成裝 / 神器 / 轉職反查器 */}
        {activeTab === "items" && (
          <GlobalItemsPanel
            items={metaData.global_items}
            onInspectUnitItemInExplorer={jumpToExplorerWithUnitAndItem}
          />
        )}

        {/* 分頁三：多條件 Explorer 探索器 */}
        {activeTab === "explorer" && (
          <AdvancedExplorerPanel
            catalog={metaData.explorer_catalog}
            patreonStatus={patreonStatus}
            onConnectPatreon={handleConnectPatreon}
            onLogoutPatreon={handleLogoutPatreon}
            isAuthenticating={isAuthenticatingPatreon}
            externalSeedFilters={explorerSeedFilters}
          />
        )}

        {/* 分頁四：雙版本對比 & 更新公告歸因分析 */}
        {activeTab === "compare" && <PatchComparePanel />}

        {/* 分頁一：陣容 Meta 排行 & 散點圖 */}
        {activeTab === "comps" && (
          <>
            {/* 四大重點指標卡片 */}
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-slate-800 bg-[#101726] p-4">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>分析陣容數（過濾後 / 總數）</span>
                  <Filter className="h-4 w-4 text-cyan-400" />
                </div>
                <div className="mt-2 flex items-baseline gap-1.5">
                  <span className="font-mono text-2xl font-extrabold text-white">
                    {filteredAndScoredComps.length}
                  </span>
                  <span className="text-xs text-slate-400">
                    / {metaData.compositions.length} 組陣容
                  </span>
                </div>
                <div className="mt-1 text-[11px] text-slate-500">
                  最低場數門檻：{minPlayCount.toLocaleString()} 場
                </div>
              </div>

              <div className="rounded-xl border border-cyan-500/30 bg-gradient-to-br from-[#101b2d] to-[#101726] p-4">
                <div className="flex items-center justify-between text-xs text-cyan-300">
                  <span>
                    當前權重榜首 ({noSpatMode ? "無轉職裸陣" : "#1 版本答案"})
                  </span>
                  <Trophy className="h-4 w-4 text-amber-400" />
                </div>
                <div
                  className="mt-2 truncate text-base font-bold text-white"
                  data-testid="top-comp-name"
                >
                  {summaryStats
                    ? summaryStats.topRanked.comp_name
                    : "無符合陣容"}
                </div>
                <div className="mt-1 flex items-center gap-3 text-xs text-slate-400">
                  <span>
                    綜合分：
                    <strong className="font-mono text-cyan-300">
                      {summaryStats
                        ? summaryStats.topRanked.custom_score.toFixed(1)
                        : "-"}
                    </strong>
                  </span>
                  <span>
                    貝氏名次：
                    <strong className="font-mono text-emerald-300">
                      {summaryStats
                        ? summaryStats.topRanked.adj_avg_place.toFixed(2)
                        : "-"}
                    </strong>
                  </span>
                </div>
              </div>

              <div className="rounded-xl border border-slate-800 bg-[#101726] p-4">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>最高前四穩分陣容</span>
                  <ShieldCheck className="h-4 w-4 text-sky-400" />
                </div>
                <div className="mt-2 truncate text-base font-bold text-white">
                  {summaryStats
                    ? summaryStats.bestTop4.comp_name
                    : "無符合陣容"}
                </div>
                <div className="mt-1 text-xs text-slate-400">
                  前四率：
                  <strong className="font-mono text-sky-300">
                    {summaryStats
                      ? `${summaryStats.bestTop4.top4_rate.toFixed(1)}%`
                      : "-"}
                  </strong>{" "}
                  （{summaryStats?.bestTop4.play_count.toLocaleString() || 0}{" "}
                  場）
                </div>
              </div>

              <div className="rounded-xl border border-slate-800 bg-[#101726] p-4">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>最高吃雞上限陣容</span>
                  <Flame className="h-4 w-4 text-amber-400" />
                </div>
                <div className="mt-2 truncate text-base font-bold text-white">
                  {summaryStats ? summaryStats.bestWin.comp_name : "無符合陣容"}
                </div>
                <div className="mt-1 text-xs text-slate-400">
                  吃雞率：
                  <strong className="font-mono text-amber-300">
                    {summaryStats
                      ? `${summaryStats.bestWin.win_rate.toFixed(1)}%`
                      : "-"}
                  </strong>{" "}
                  （{summaryStats?.bestWin.play_count.toLocaleString() || 0}{" "}
                  場）
                </div>
              </div>
            </div>

            {/* 控制面板區：動態權重調校器 + 陣容篩選器 */}
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              {/* 左側：動態權重調校器 */}
              <section className="rounded-2xl border border-slate-800 bg-[#101726] p-5 shadow-lg lg:col-span-7">
                <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                  <div className="flex items-center gap-2">
                    <Sliders className="h-4 w-4 text-cyan-400" />
                    <h2 className="text-base font-bold text-white">
                      動態權重調校器（Custom Tier Score）
                    </h2>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {(
                      Object.keys(PRESET_CONFIGS) as Array<
                        Exclude<PresetKey, "custom">
                      >
                    ).map((key) => {
                      const cfg = PRESET_CONFIGS[key];
                      const isActive = activePreset === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => applyPreset(key)}
                          data-testid={`preset-${key}`}
                          className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                            isActive
                              ? "bg-cyan-500 text-slate-950 shadow-sm shadow-cyan-500/30"
                              : "border border-slate-700 bg-slate-800/80 text-slate-300 hover:border-slate-600 hover:text-white"
                          }`}
                          title={cfg.desc}
                        >
                          {cfg.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-4">
                  <div>
                    <div className="mb-1 flex items-center justify-between text-xs">
                      <label
                        htmlFor="slider-place"
                        className="font-medium text-slate-200"
                      >
                        1. 修正平均名次權重（貝氏平滑{" "}
                        <span className="font-mono text-emerald-300">
                          {noSpatMode ? "score_place_no_spat" : "score_place"}
                        </span>
                        ）
                      </label>
                      <span className="font-mono text-emerald-300">
                        設定 {weights.place} ｜ 實際比重{" "}
                        <strong>
                          {(normalizedWeights.place * 100).toFixed(0)}%
                        </strong>
                      </span>
                    </div>
                    <input
                      id="slider-place"
                      data-testid="slider-place"
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={weights.place}
                      onChange={(e) =>
                        updateSingleWeight("place", Number(e.target.value))
                      }
                      className="h-2 w-full cursor-pointer rounded-lg bg-slate-800"
                    />
                  </div>

                  <div>
                    <div className="mb-1 flex items-center justify-between text-xs">
                      <label
                        htmlFor="slider-top4"
                        className="font-medium text-slate-200"
                      >
                        2. 前四穩分率權重（保底爛分能力{" "}
                        <span className="font-mono text-sky-300">
                          score_top4
                        </span>
                        ）
                      </label>
                      <span className="font-mono text-sky-300">
                        設定 {weights.top4} ｜ 實際比重{" "}
                        <strong>
                          {(normalizedWeights.top4 * 100).toFixed(0)}%
                        </strong>
                      </span>
                    </div>
                    <input
                      id="slider-top4"
                      data-testid="slider-top4"
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={weights.top4}
                      onChange={(e) =>
                        updateSingleWeight("top4", Number(e.target.value))
                      }
                      className="h-2 w-full cursor-pointer rounded-lg bg-slate-800"
                    />
                  </div>

                  <div>
                    <div className="mb-1 flex items-center justify-between text-xs">
                      <label
                        htmlFor="slider-win"
                        className="font-medium text-slate-200"
                      >
                        3. 吃雞上限率權重（大成登頂能力{" "}
                        <span className="font-mono text-amber-300">
                          score_win
                        </span>
                        ）
                      </label>
                      <span className="font-mono text-amber-300">
                        設定 {weights.win} ｜ 實際比重{" "}
                        <strong>
                          {(normalizedWeights.win * 100).toFixed(0)}%
                        </strong>
                      </span>
                    </div>
                    <input
                      id="slider-win"
                      data-testid="slider-win"
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={weights.win}
                      onChange={(e) =>
                        updateSingleWeight("win", Number(e.target.value))
                      }
                      className="h-2 w-full cursor-pointer rounded-lg bg-slate-800"
                    />
                  </div>
                </div>

                {/* 排除轉職紋章混淆變數開關 + 即時公式 */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#0b101c] px-3.5 py-2.5 text-xs text-slate-300">
                  <label className="flex cursor-pointer items-center gap-2 font-medium text-amber-200">
                    <input
                      type="checkbox"
                      data-testid="toggle-no-spat"
                      checked={noSpatMode}
                      onChange={(e) => setNoSpatMode(e.target.checked)}
                      className="rounded accent-amber-400"
                    />
                    <span>
                      🚫 排除轉職紋章虛高（改用「無轉職裸陣名次」評分）
                    </span>
                  </label>
                  <code className="font-mono text-[11px] text-cyan-200">
                    <Sparkles className="mr-1 inline h-3 w-3 text-cyan-400" />
                    {(normalizedWeights.place * 100).toFixed(0)}%×名次 +{" "}
                    {(normalizedWeights.top4 * 100).toFixed(0)}%×前四 +{" "}
                    {(normalizedWeights.win * 100).toFixed(0)}%×吃雞
                  </code>
                </div>
              </section>

              {/* 右側：陣容篩選與樣本門檻 */}
              <section className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-[#101726] p-5 shadow-lg lg:col-span-5">
                <div className="space-y-4">
                  <div className="flex items-center gap-2">
                    <Search className="h-4 w-4 text-cyan-400" />
                    <h2 className="text-base font-bold text-white">
                      陣容篩選與樣本門檻
                    </h2>
                  </div>

                  <div>
                    <label
                      htmlFor="comp-search"
                      className="mb-1.5 block text-xs font-medium text-slate-300"
                    >
                      輸入英雄名稱或羈絆快速過濾（支援繁中 / 英文）
                    </label>
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
                      <input
                        id="comp-search"
                        data-testid="comp-search-input"
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="例如：賈克斯、瑟菈紛、保鑣、K/DA、Jax..."
                        className="w-full rounded-xl border border-slate-700 bg-[#0b101c] py-2 pl-9 pr-8 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                      />
                      {searchQuery && (
                        <button
                          type="button"
                          onClick={() => setSearchQuery("")}
                          className="absolute right-2.5 top-2.5 text-slate-400 hover:text-white"
                          aria-label="清除搜尋"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      )}
                    </div>

                    {popularTraits.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {popularTraits.map((trait) => {
                          const selected =
                            searchQuery.toLowerCase() === trait.toLowerCase();
                          return (
                            <button
                              key={trait}
                              type="button"
                              onClick={() =>
                                setSearchQuery(selected ? "" : trait)
                              }
                              className={`rounded-md border px-2 py-0.5 text-[11px] transition ${
                                selected
                                  ? "border-cyan-400 bg-cyan-500/20 text-cyan-200"
                                  : "border-slate-700/80 bg-slate-800/60 text-slate-300 hover:border-slate-600"
                              }`}
                            >
                              {trait}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="pt-1">
                    <div className="mb-1.5 flex items-center justify-between text-xs">
                      <label
                        htmlFor="min-play-slider"
                        className="font-medium text-slate-300"
                      >
                        最低場數過濾門檻（過濾極端冷門雜訊）
                      </label>
                      <span className="font-mono font-bold text-cyan-300">
                        ≥ {minPlayCount.toLocaleString()} 場
                      </span>
                    </div>
                    <input
                      id="min-play-slider"
                      data-testid="min-play-slider"
                      type="range"
                      min={0}
                      max={3000}
                      step={50}
                      value={minPlayCount}
                      onChange={(e) => setMinPlayCount(Number(e.target.value))}
                      className="h-2 w-full cursor-pointer rounded-lg bg-slate-800"
                    />
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {[
                        { label: "全部 (0+)", val: 0 },
                        { label: "100+ 場 (預設)", val: 100 },
                        { label: "500+ 場 (主流)", val: 500 },
                        { label: "2000+ 場 (熱門)", val: 2000 },
                      ].map((opt) => (
                        <button
                          key={opt.val}
                          type="button"
                          onClick={() => setMinPlayCount(opt.val)}
                          className={`rounded-md border px-2 py-1 text-[11px] font-medium transition ${
                            minPlayCount === opt.val
                              ? "border-cyan-400 bg-cyan-500/20 text-cyan-200"
                              : "border-slate-700 bg-slate-800/60 text-slate-400 hover:text-slate-200"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="mt-4 rounded-xl border border-slate-800 bg-[#0b101c] px-3.5 py-2 text-[11px] text-slate-400">
                  ⚔️ <strong className="text-cyan-300">打機秒查出裝</strong>
                  ：直接點擊下方排行榜任意一列陣容，即刻彈出該陣容主 C 的
                  <span className="text-emerald-300">推薦三神裝、平替裝與避雷裝</span>！
                </div>
              </section>
            </div>

            {/* 四象限散點圖 */}
            <MetaScatterChart
              data={filteredAndScoredComps}
              onSelectComp={setSelectedCompForItems}
            />

            {/* 陣容綜合評分排行榜 */}
            <section className="overflow-hidden rounded-2xl border border-slate-800 bg-[#101726] shadow-lg">
              <div className="flex flex-col justify-between gap-2 border-b border-slate-800 px-5 py-4 sm:flex-row sm:items-center">
                <div>
                  <h2 className="text-base font-bold text-white">
                    陣容綜合評分排行榜（點擊任一陣容即展開主 C 出裝速查）
                  </h2>
                  <p className="text-xs text-slate-400">
                    依據上方滑桿即時重算 0–100 分；點擊「⚔️ 查出裝」查看主 C 核心三神裝、平替散件裝與奧恩神器
                  </p>
                </div>
                <div className="text-xs text-slate-400">
                  目前模式：
                  <span className="ml-1 font-semibold text-cyan-300">
                    {activePreset === "custom"
                      ? "自訂權重比例"
                      : PRESET_CONFIGS[activePreset].label}
                    {noSpatMode ? "（無轉職裸陣）" : ""}
                  </span>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[1040px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-800 bg-[#0c1220] text-xs font-semibold uppercase tracking-wider text-slate-400">
                      <th className="px-4 py-3 text-center">排名</th>
                      <th className="px-4 py-3">陣容名稱 / 核心羈絆與英雄</th>
                      <th className="px-4 py-3">綜合評分 (0–100)</th>
                      <th className="px-4 py-3 text-right">
                        {noSpatMode ? "裸陣貝氏名次" : "貝氏修正名次"}
                      </th>
                      <th className="px-4 py-3 text-right">原始 / 無轉職</th>
                      <th className="px-4 py-3 text-center">版本升跌</th>
                      <th className="px-4 py-3 text-right">前四率 %</th>
                      <th className="px-4 py-3 text-right">吃雞率 %</th>
                      <th className="px-4 py-3 text-right">樣本場數</th>
                      <th className="px-4 py-3 text-center">實戰出裝</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {filteredAndScoredComps.length === 0 ? (
                      <tr>
                        <td
                          colSpan={10}
                          className="px-6 py-12 text-center text-sm text-slate-400"
                        >
                          找不到符合條件的陣容，請清除搜尋字串或調低最低場數過濾門檻。
                        </td>
                      </tr>
                    ) : (
                      filteredAndScoredComps.map((comp) => {
                        const tierInfo = getTierBadge(comp.custom_score);
                        const quad = classifyQuadrant(
                          comp.top4_rate,
                          comp.win_rate,
                          medTop4,
                          medWin
                        );
                        const hasPenalty = comp.bayesian_shrinkage >= 0.08;

                        return (
                          <tr
                            key={comp.comp_id}
                            data-testid="comp-table-row"
                            onClick={() => setSelectedCompForItems(comp)}
                            className="cursor-pointer transition hover:bg-slate-800/50"
                          >
                            <td className="px-4 py-3.5 text-center">
                              <div className="flex items-center justify-center gap-2">
                                <span className="w-6 font-mono text-xs font-bold text-slate-400">
                                  #{comp.rank}
                                </span>
                                <span
                                  className={`inline-flex h-6 w-6 items-center justify-center rounded-md text-xs font-extrabold ${tierInfo.cls}`}
                                >
                                  {tierInfo.tier}
                                </span>
                              </div>
                            </td>

                            <td className="px-4 py-3.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-bold text-white">
                                  {comp.comp_name}
                                </span>
                                <span
                                  className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${quad.badgeClass}`}
                                >
                                  {quad.label}
                                </span>
                                {comp.playstyle_tag && (
                                  <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                                    {comp.playstyle_tag}
                                  </span>
                                )}
                                {comp.team_planner_code && (
                                  <button
                                    type="button"
                                    onClick={(e) =>
                                      handleCopyPlannerCode(
                                        e,
                                        comp.comp_id,
                                        comp.team_planner_code
                                      )
                                    }
                                    className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800/70 px-1.5 py-0.5 text-[10px] text-slate-300 transition hover:border-cyan-500/50 hover:text-cyan-300"
                                    title="複製 Riot 官方陣容規劃器代碼"
                                  >
                                    {copiedCodeId === comp.comp_id ? (
                                      <>
                                        <Check className="h-3 w-3 text-emerald-400" />
                                        <span className="text-emerald-300">
                                          已複製
                                        </span>
                                      </>
                                    ) : (
                                      <>
                                        <Copy className="h-3 w-3" />
                                        <span>陣容碼</span>
                                      </>
                                    )}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    togglePinComp(comp.comp_id);
                                  }}
                                  className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] transition ${
                                    pinnedCompIds.includes(comp.comp_id)
                                      ? "border-amber-400/60 bg-amber-500/20 text-amber-300"
                                      : "border-slate-700 bg-slate-800/70 text-slate-400 hover:border-amber-400/50 hover:text-amber-300"
                                  }`}
                                  title={
                                    pinnedCompIds.includes(comp.comp_id)
                                      ? "從本局備選列移除"
                                      : "釘選到本局備選列（最多 4 套）"
                                  }
                                >
                                  <Pin className="h-3 w-3" />
                                  <span>
                                    {pinnedCompIds.includes(comp.comp_id)
                                      ? "已釘"
                                      : "釘選"}
                                  </span>
                                </button>
                              </div>

                              {/* 核心羈絆標籤 */}
                              <div className="mt-1.5 flex flex-wrap items-center gap-1">
                                {comp.core_traits.map((trait) => (
                                  <span
                                    key={`t-${trait}`}
                                    className="rounded bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-medium text-indigo-300 ring-1 ring-indigo-500/30"
                                  >
                                    {trait}
                                  </span>
                                ))}
                              </div>

                              {/* 英雄頭像 + 核心裝備縮圖列 */}
                              {comp.champion_previews &&
                              comp.champion_previews.length > 0 ? (
                                <div
                                  className="mt-2 flex flex-wrap items-start gap-1.5 xl:flex-nowrap"
                                  data-testid="comp-unit-thumbs"
                                >
                                  {comp.champion_previews.map((unit) => (
                                    <div
                                      key={`u-${unit.unit_name}`}
                                      className="flex w-[42px] shrink-0 flex-col items-center"
                                      title={
                                        unit.top_items.length > 0
                                          ? `${unit.unit_name}｜推薦裝：${unit.top_items
                                              .map((i) => i.item_name)
                                              .join("、")}`
                                          : unit.unit_name
                                      }
                                    >
                                      <div className="relative">
                                        {unit.unit_icon ? (
                                          /* eslint-disable-next-line @next/next/no-img-element */
                                          <img
                                            src={unit.unit_icon}
                                            alt={unit.unit_name}
                                            className={`h-9 w-9 rounded-lg object-cover ${
                                              unit.is_carry
                                                ? "ring-2 ring-amber-400/90 shadow-sm shadow-amber-500/30"
                                                : "ring-1 ring-slate-700"
                                            }`}
                                            loading="lazy"
                                          />
                                        ) : (
                                          <div
                                            className={`flex h-9 w-9 items-center justify-center rounded-lg bg-slate-800 text-[10px] font-bold text-slate-300 ${
                                              unit.is_carry
                                                ? "ring-2 ring-amber-400/80"
                                                : "ring-1 ring-slate-700"
                                            }`}
                                          >
                                            {unit.unit_name.slice(0, 2)}
                                          </div>
                                        )}
                                        {unit.is_carry && (
                                          <span className="absolute -right-1 -top-1 rounded bg-amber-400 px-1 text-[8px] font-black leading-tight text-slate-950 shadow">
                                            C
                                          </span>
                                        )}
                                      </div>

                                      {/* 裝備小縮圖（緊貼英雄頭像下方） */}
                                      {unit.top_items.length > 0 && (
                                        <div className="-mt-1.5 z-10 flex items-center justify-center gap-0.5">
                                          {unit.top_items.map((it) => (
                                            /* eslint-disable-next-line @next/next/no-img-element */
                                            <img
                                              key={it.item_id}
                                              src={it.item_icon}
                                              alt={it.item_name}
                                              title={it.item_name}
                                              className="h-3.5 w-3.5 rounded-[3px] bg-slate-950 ring-1 ring-slate-900"
                                              loading="lazy"
                                            />
                                          ))}
                                        </div>
                                      )}

                                      <span className="mt-0.5 max-w-[44px] truncate text-[10px] text-slate-400">
                                        {unit.unit_name}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <div className="mt-1.5 flex flex-wrap items-center gap-1">
                                  {comp.core_champions
                                    .slice(0, 7)
                                    .map((champ) => (
                                      <span
                                        key={`c-${champ}`}
                                        className="rounded bg-slate-800/90 px-1.5 py-0.5 text-[11px] text-slate-300"
                                      >
                                        {champ}
                                      </span>
                                    ))}
                                </div>
                              )}
                            </td>

                            <td className="px-4 py-3.5">
                              <div className="w-32">
                                <div className="mb-1 flex items-baseline justify-between">
                                  <span className="font-mono text-sm font-extrabold text-cyan-300">
                                    {comp.custom_score.toFixed(1)}
                                  </span>
                                  <span className="text-[10px] text-slate-500">
                                    / 100
                                  </span>
                                </div>
                                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                                  <div
                                    className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-emerald-400 transition-all duration-300"
                                    style={{
                                      width: `${Math.min(
                                        100,
                                        Math.max(4, comp.custom_score)
                                      )}%`,
                                    }}
                                  />
                                </div>
                              </div>
                            </td>

                            <td className="px-4 py-3.5 text-right">
                              <div className="font-mono text-sm font-bold text-emerald-300">
                                {comp.adj_avg_place.toFixed(2)}
                              </div>
                              {comp.place_std_dev !== null && (
                                <div
                                  className={`font-mono text-[10px] ${
                                    comp.place_std_dev <= 2.15
                                      ? "text-emerald-400/90"
                                      : comp.place_std_dev >= 2.32
                                      ? "text-amber-400"
                                      : "text-slate-400"
                                  }`}
                                  title="1–8 名分布標準差 σ（越小越穩、越大越兩極大起大落）"
                                >
                                  σ {comp.place_std_dev.toFixed(2)}{" "}
                                  {comp.place_std_dev <= 2.15
                                    ? "極穩"
                                    : comp.place_std_dev >= 2.32
                                    ? "高波動"
                                    : ""}
                                </div>
                              )}
                              {hasPenalty && !noSpatMode && (
                                <div className="text-[10px] text-amber-400">
                                  +{comp.bayesian_shrinkage.toFixed(2)} 細樣本修正
                                </div>
                              )}
                            </td>

                            <td className="px-4 py-3.5 text-right font-mono text-xs text-slate-300">
                              <div>{comp.avg_place.toFixed(2)}</div>
                              {comp.place_no_spat !== null && (
                                <div className="text-[10px] text-slate-500">
                                  裸陣 {comp.place_no_spat.toFixed(2)}
                                </div>
                              )}
                            </td>

                            <td className="px-4 py-3.5 text-center">
                              {comp.avg_place_delta === null ? (
                                <span className="rounded bg-slate-800/80 px-2 py-0.5 text-[11px] text-slate-500">
                                  首筆基準
                                </span>
                              ) : comp.avg_place_delta < -0.005 ? (
                                <span className="inline-flex items-center gap-0.5 rounded bg-emerald-500/15 px-2 py-0.5 font-mono text-xs font-semibold text-emerald-300">
                                  ▲ {comp.avg_place_delta.toFixed(2)}
                                </span>
                              ) : comp.avg_place_delta > 0.005 ? (
                                <span className="inline-flex items-center gap-0.5 rounded bg-rose-500/15 px-2 py-0.5 font-mono text-xs font-semibold text-rose-300">
                                  ▼ +{comp.avg_place_delta.toFixed(2)}
                                </span>
                              ) : (
                                <span className="font-mono text-xs text-slate-400">
                                  0.00
                                </span>
                              )}
                            </td>

                            <td className="px-4 py-3.5 text-right font-mono text-sm font-semibold text-sky-300">
                              {comp.top4_rate.toFixed(1)}%
                            </td>

                            <td className="px-4 py-3.5 text-right font-mono text-sm font-semibold text-amber-300">
                              {comp.win_rate.toFixed(1)}%
                            </td>

                            <td className="px-4 py-3.5 text-right">
                              <div className="font-mono text-sm font-medium text-white">
                                {comp.play_count.toLocaleString()}
                              </div>
                              <div className="font-mono text-[10px] text-slate-400">
                                每局{" "}
                                {(comp.pick_rate > 2
                                  ? comp.pick_rate / 100
                                  : comp.pick_rate
                                ).toFixed(2)}
                              </div>
                            </td>

                            <td className="px-4 py-3.5 text-center">
                              <button
                                type="button"
                                data-testid="open-comp-items-btn"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedCompForItems(comp);
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1.5 text-xs font-bold text-cyan-300 transition hover:bg-cyan-500/25"
                              >
                                <Swords className="h-3.5 w-3.5" />
                                <span>查出裝</span>
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </main>

      {/* 陣容主 C 出裝 / 平替裝 / 神器速查抽屜 */}
      <CompItemDrawer
        comp={selectedCompForItems}
        allComps={metaData.compositions}
        activeDate={metaData.active_date}
        onClose={() => setSelectedCompForItems(null)}
        onJumpToExplorer={(unitId) => jumpToExplorerWithUnit(unitId)}
        onSelectComp={(c) => setSelectedCompForItems(c)}
        isPinned={
          selectedCompForItems
            ? pinnedCompIds.includes(selectedCompForItems.comp_id)
            : false
        }
        onTogglePin={togglePinComp}
      />

      {/* 右側「數據指標小教室」抽屜 */}
      <DataScienceDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
      />
    </div>
  );
}
