"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Bookmark,
  BookmarkPlus,
  CheckCircle2,
  KeyRound,
  Loader2,
  LogOut,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Undo2,
  X,
} from "lucide-react";
import {
  ExplorerCatalog,
  ExplorerCatalogOption,
  ExplorerFilterInput,
  ExplorerItemResult,
  ExplorerQueryResponse,
  ExplorerTraitResult,
  ExplorerUnitResult,
  ItemCategory,
  PatreonAuthStatus,
} from "@/types/meta";
import SearchableSelect from "@/components/SearchableSelect";

interface AdvancedExplorerPanelProps {
  catalog: ExplorerCatalog;
  patreonStatus: PatreonAuthStatus;
  onConnectPatreon: () => Promise<void>;
  onLogoutPatreon: () => Promise<void>;
  isAuthenticating: boolean;
  externalSeedFilters?: ExplorerFilterInput[] | null;
}

type ResultTab = "items" | "units" | "traits";
type SortKey = "name" | "place" | "delta" | "top4" | "win" | "play_rate";
type SortDir = "asc" | "desc";
type StatMode = "bayesian" | "raw";

const COST_RING: Record<number, string> = {
  1: "ring-slate-400/70",
  2: "ring-emerald-400/85",
  3: "ring-sky-400/85",
  4: "ring-purple-400/90",
  5: "ring-amber-400/95",
};

const ITEM_CAT_PILLS: Array<{ key: "all" | ItemCategory; label: string }> = [
  { key: "all", label: "全部" },
  { key: "craftable", label: "合成裝" },
  { key: "artifact", label: "神器" },
  { key: "radiant", label: "聖光" },
  { key: "emblem", label: "紋章" },
];

const ITEM_CAT_BADGE: Record<string, { label: string; cls: string }> = {
  craftable: {
    label: "合成",
    cls: "bg-slate-800/90 text-slate-300 border-slate-700",
  },
  artifact: {
    label: "神器",
    cls: "bg-amber-500/15 text-amber-300 border-amber-500/40",
  },
  radiant: {
    label: "聖光",
    cls: "bg-yellow-400/15 text-yellow-200 border-yellow-400/40",
  },
  emblem: {
    label: "紋章",
    cls: "bg-purple-500/15 text-purple-300 border-purple-500/40",
  },
  support: {
    label: "輔助",
    cls: "bg-teal-500/15 text-teal-300 border-teal-500/40",
  },
};

function getPlaceColor(place: number): string {
  if (!Number.isFinite(place) || place <= 0) return "text-slate-300";
  if (place <= 3.75) return "text-emerald-300";
  if (place <= 4.15) return "text-emerald-400";
  if (place <= 4.4) return "text-teal-300";
  if (place <= 4.6) return "text-slate-200";
  if (place <= 4.85) return "text-amber-300";
  return "text-rose-400";
}

function getDeltaColor(delta: number): string {
  if (!Number.isFinite(delta)) return "text-slate-300";
  if (delta <= -0.35) return "text-emerald-300 font-extrabold";
  if (delta <= -0.1) return "text-emerald-400 font-bold";
  if (delta <= -0.02) return "text-teal-300 font-semibold";
  if (delta < 0.05) return "text-slate-300";
  if (delta < 0.2) return "text-amber-300 font-semibold";
  return "text-rose-400 font-bold";
}

function formatDelta(delta: number): string {
  if (!Number.isFinite(delta)) return "0.00";
  const sign = delta > 0 ? "+" : "";
  return `${sign}${delta.toFixed(2)}`;
}

function parseTraitMeta(t: ExplorerTraitResult): {
  baseId: string;
  tier: number;
} {
  if (t.base_trait_id) {
    return { baseId: t.base_trait_id, tier: Math.max(1, t.tier || 1) };
  }
  const idx = t.trait_id.lastIndexOf("-");
  if (idx > 0 && /^\d+$/.test(t.trait_id.slice(idx + 1))) {
    return {
      baseId: t.trait_id.slice(0, idx),
      tier: Math.max(1, Number(t.trait_id.slice(idx + 1)) || 1),
    };
  }
  return { baseId: t.trait_id, tier: 1 };
}

export default function AdvancedExplorerPanel({
  catalog,
  patreonStatus,
  onConnectPatreon,
  onLogoutPatreon,
  isAuthenticating,
  externalSeedFilters,
}: AdvancedExplorerPanelProps) {
  const unitMap = useMemo(() => {
    const m = new Map<string, ExplorerCatalogOption>();
    for (const u of catalog.units) m.set(u.id, u);
    return m;
  }, [catalog.units]);

  const itemMap = useMemo(() => {
    const m = new Map<string, ExplorerCatalogOption>();
    for (const i of catalog.items) m.set(i.id, i);
    return m;
  }, [catalog.items]);

  const traitMap = useMemo(() => {
    const m = new Map<string, ExplorerCatalogOption>();
    for (const t of catalog.traits) m.set(t.id, t);
    return m;
  }, [catalog.traits]);

  const defaultUnitId = useMemo(() => {
    const jax = catalog.units.find((u) => u.id.includes("Jax"));
    return jax?.id || catalog.units[0]?.id || "DA_Jax19";
  }, [catalog.units]);

  const defaultItemId = useMemo(() => {
    const exactTitans = catalog.items.find(
      (i) =>
        i.id === "DA_TitansResolve" ||
        (i.id.includes("TitansResolve") &&
          !i.id.toLowerCase().includes("radiant"))
    );
    return exactTitans?.id || catalog.items[0]?.id || "DA_TitansResolve";
  }, [catalog.items]);

  const [filters, setFilters] = useState<ExplorerFilterInput[]>(() => [
    { type: "unit", id: defaultUnitId, star: 0, exclude: false },
  ]);
  const [rankGroup, setRankGroup] = useState<number>(1);
  const [minGames, setMinGames] = useState<number>(40);
  const [autoQuery, setAutoQuery] = useState<boolean>(true);
  const [statMode, setStatMode] = useState<StatMode>("bayesian");

  const [isQuerying, setIsQuerying] = useState<boolean>(false);
  const [result, setResult] = useState<ExplorerQueryResponse | null>(null);
  const [resultTab, setResultTab] = useState<ResultTab>("items");
  const [onlyFocusUnitItems, setOnlyFocusUnitItems] = useState<boolean>(true);
  const [itemCatFilter, setItemCatFilter] = useState<"all" | ItemCategory>(
    "all"
  );
  const [tableSearch, setTableSearch] = useState<string>("");
  const [sortKey, setSortKey] = useState<SortKey>("delta");
  const [sortDir, setSortDir] = useState<SortDir>("asc");

  const reqSeqRef = useRef<number>(0);
  const abortRef = useRef<AbortController | null>(null);

  // 逐步差異對比（Step-by-Step Delta）與常用書籤（localStorage）
  interface QuerySnapshot {
    signature: string;
    filters: ExplorerFilterInput[];
    rankGroup: number;
    base: NonNullable<ExplorerQueryResponse["base"]>;
  }
  interface ExplorerBookmark {
    id: string;
    label: string;
    filters: ExplorerFilterInput[];
    rankGroup: number;
  }

  const [prevSnapshot, setPrevSnapshot] = useState<QuerySnapshot | null>(null);
  const lastSnapshotRef = useRef<QuerySnapshot | null>(null);
  const [bookmarks, setBookmarks] = useState<ExplorerBookmark[]>([]);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem("tft_explorer_bookmarks_v1");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setBookmarks(parsed);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const persistBookmarks = (next: ExplorerBookmark[]) => {
    setBookmarks(next);
    try {
      window.localStorage.setItem(
        "tft_explorer_bookmarks_v1",
        JSON.stringify(next)
      );
    } catch {
      // ignore storage errors
    }
  };

  const buildQueryLabel = useCallback(
    (targetFilters: ExplorerFilterInput[]) => {
      return targetFilters
        .map((f) => {
          const prefix = f.exclude ? "¬" : "";
          if (f.type === "unit") {
            const name = unitMap.get(f.id)?.name || f.id;
            const star = f.star && f.star > 0 ? ` ${f.star}★` : "";
            return `${prefix}${name}${star}`;
          }
          if (f.type === "item") {
            const iName = itemMap.get(f.id)?.name || f.id;
            const uName = f.unit_id ? unitMap.get(f.unit_id)?.name || "" : "";
            return uName ? `${prefix}${iName}@${uName}` : `${prefix}${iName}`;
          }
          const tName = traitMap.get(f.id)?.name || f.id;
          return `${prefix}${tName} ${f.tier || 1}階`;
        })
        .join(" + ");
    },
    [unitMap, itemMap, traitMap]
  );

  const buildSignature = (targetFilters: ExplorerFilterInput[], rg: number) =>
    `${rg}|${JSON.stringify(
      targetFilters.map((f) => ({
        t: f.type,
        id: f.id,
        s: f.star || 0,
        u: f.unit_id || "",
        tr: f.tier || 1,
        e: Boolean(f.exclude),
      }))
    )}`;

  const handleSaveBookmark = () => {
    if (filters.length === 0) return;
    const label = buildQueryLabel(filters);
    const id = buildSignature(filters, rankGroup);
    if (bookmarks.some((b) => b.id === id)) return;
    const next: ExplorerBookmark[] = [
      {
        id,
        label,
        filters: filters.map((f) => ({ ...f })),
        rankGroup,
      },
      ...bookmarks,
    ].slice(0, 12);
    persistBookmarks(next);
  };

  const handleLoadBookmark = (b: ExplorerBookmark) => {
    setRankGroup(b.rankGroup);
    setFilters(b.filters.map((f) => ({ ...f })));
  };

  const handleDeleteBookmark = (id: string) => {
    persistBookmarks(bookmarks.filter((b) => b.id !== id));
  };

  const handleUndoStep = () => {
    if (!prevSnapshot) return;
    setRankGroup(prevSnapshot.rankGroup);
    setFilters(prevSnapshot.filters.map((f) => ({ ...f })));
  };

  const executeQuery = useCallback(
    async (targetFilters: ExplorerFilterInput[], rg: number, mg: number) => {
      if (targetFilters.length === 0) return;
      const seq = ++reqSeqRef.current;
      if (abortRef.current) {
        abortRef.current.abort();
      }
      const controller = new AbortController();
      abortRef.current = controller;

      setIsQuerying(true);
      try {
        const res = await fetch("/api/explorer", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            filters: targetFilters,
            rank_group: rg,
            patch_id: catalog.patch_id,
            min_games: mg,
          }),
          signal: controller.signal,
        });
        const json: ExplorerQueryResponse = await res.json();
        if (seq === reqSeqRef.current) {
          if (json.ok && json.base) {
            const sig = buildSignature(targetFilters, rg);
            const prev = lastSnapshotRef.current;
            if (prev && prev.signature !== sig) {
              setPrevSnapshot(prev);
            }
            lastSnapshotRef.current = {
              signature: sig,
              filters: targetFilters.map((f) => ({ ...f })),
              rankGroup: rg,
              base: json.base,
            };
          }
          setResult(json);
        }
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        if (seq === reqSeqRef.current) {
          const msg =
            err instanceof Error ? err.message : "查詢發生網路錯誤";
          setResult({ ok: false, error: msg });
        }
      } finally {
        if (seq === reqSeqRef.current) {
          setIsQuerying(false);
        }
      }
    },
    [catalog.patch_id]
  );

  // 外部跳轉帶入條件
  useEffect(() => {
    if (externalSeedFilters && externalSeedFilters.length > 0) {
      setFilters(externalSeedFilters);
      executeQuery(externalSeedFilters, rankGroup, minGames);
    }
  }, [externalSeedFilters, executeQuery, rankGroup, minGames]);

  // tactics.tools 風格：條件/分段/最低場數變動時自動防抖即時查詢
  useEffect(() => {
    if (!autoQuery || filters.length === 0) return;
    const timer = window.setTimeout(() => {
      executeQuery(filters, rankGroup, minGames);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [autoQuery, filters, rankGroup, minGames, executeQuery]);

  const addFilter = (type: "unit" | "item" | "trait") => {
    const firstSelectedUnit =
      filters.find((f) => f.type === "unit" && !f.exclude)?.id ||
      filters.find((f) => f.type === "unit")?.id ||
      defaultUnitId;
    if (type === "unit") {
      setFilters((prev) => [
        ...prev,
        { type: "unit", id: defaultUnitId, star: 0, exclude: false },
      ]);
    } else if (type === "item") {
      setFilters((prev) => [
        ...prev,
        {
          type: "item",
          id: defaultItemId,
          unit_id: firstSelectedUnit,
          exclude: false,
        },
      ]);
    } else {
      const firstTrait = catalog.traits[0]?.id || "DA_Bodyguard19";
      setFilters((prev) => [
        ...prev,
        { type: "trait", id: firstTrait, tier: 1, exclude: false },
      ]);
    }
  };

  const updateFilter = (index: number, patch: Partial<ExplorerFilterInput>) => {
    setFilters((prev) =>
      prev.map((f, i) => (i === index ? { ...f, ...patch } : f))
    );
  };

  const removeFilter = (index: number) => {
    setFilters((prev) => {
      if (prev.length <= 1) return prev;
      return prev.filter((_, i) => i !== index);
    });
  };

  const resetFilters = () => {
    setFilters([{ type: "unit", id: defaultUnitId, star: 0, exclude: false }]);
    setTableSearch("");
  };

  // 一鍵從結果列加入或排除條件（tactics.tools 核心互動）
  const toggleDrilldownFilter = (
    candidate: ExplorerFilterInput,
    exclude: boolean
  ) => {
    setFilters((prev) => {
      const matchIdx = prev.findIndex((f) => {
        if (f.type !== candidate.type || f.id !== candidate.id) return false;
        if (f.type === "item") return f.unit_id === candidate.unit_id;
        return true;
      });

      if (matchIdx >= 0) {
        const existing = prev[matchIdx];
        if (Boolean(existing.exclude) === exclude) {
          // 再次點擊同狀態按鈕 → 若條件大於 1 則移除
          if (prev.length > 1) {
            return prev.filter((_, i) => i !== matchIdx);
          }
          return prev;
        }
        // 切換包含/排除
        return prev.map((f, i) =>
          i === matchIdx
            ? { ...f, ...candidate, exclude }
            : f
        );
      }

      return [...prev, { ...candidate, exclude }];
    });
  };

  const findFilterState = (
    candidate: Pick<ExplorerFilterInput, "type" | "id" | "unit_id">
  ): "none" | "include" | "exclude" => {
    const found = filters.find((f) => {
      if (f.type !== candidate.type || f.id !== candidate.id) return false;
      if (f.type === "item") return f.unit_id === candidate.unit_id;
      return true;
    });
    if (!found) return "none";
    return found.exclude ? "exclude" : "include";
  };

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      // 平均名次與 Delta 預設升冪（越小越強）；前四率/吃雞率/頻率預設降冪（越高越前）
      setSortDir(
        key === "place" || key === "delta" || key === "name" ? "asc" : "desc"
      );
    }
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) {
      return <ArrowUpDown className="h-3 w-3 opacity-35" />;
    }
    return sortDir === "asc" ? (
      <ArrowUp className="h-3 w-3 text-cyan-400" />
    ) : (
      <ArrowDown className="h-3 w-3 text-cyan-400" />
    );
  };

  const focusUnitCount = useMemo(() => {
    const s = new Set<string>();
    for (const f of filters) {
      if (f.type === "unit" && !f.exclude) s.add(f.id);
      if (f.type === "item" && f.unit_id) s.add(f.unit_id);
    }
    return s.size;
  }, [filters]);

  const showUnitColInItems = !onlyFocusUnitItems || focusUnitCount !== 1;

  // 過濾並排序裝備
  const displayedItems = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    const list = (result?.items || []).filter((it) => {
      if (onlyFocusUnitItems && focusUnitCount > 0 && !it.is_focus_unit) {
        return false;
      }
      if (itemCatFilter !== "all" && it.item_category !== itemCatFilter) {
        return false;
      }
      if (!q) return true;
      return (
        it.item_name.toLowerCase().includes(q) ||
        it.item_name_en.toLowerCase().includes(q) ||
        it.unit_name.toLowerCase().includes(q)
      );
    });

    const mult = sortDir === "asc" ? 1 : -1;
    return [...list].sort((a, b) => {
      if (sortKey === "name") {
        return a.item_name.localeCompare(b.item_name, "zh-Hant") * mult;
      }
      const getVal = (x: ExplorerItemResult) => {
        if (sortKey === "place") {
          return statMode === "bayesian" ? x.adj_avg_place : x.avg_place;
        }
        if (sortKey === "delta") {
          return statMode === "bayesian" ? x.adj_delta : x.delta;
        }
        if (sortKey === "top4") return x.top4_rate;
        if (sortKey === "win") return x.win_rate;
        return x.play_rate;
      };
      return (getVal(a) - getVal(b)) * mult;
    });
  }, [
    result?.items,
    onlyFocusUnitItems,
    focusUnitCount,
    itemCatFilter,
    tableSearch,
    sortKey,
    sortDir,
    statMode,
  ]);

  // 過濾並排序英雄
  const displayedUnits = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    const list = (result?.units || []).filter((u) => {
      if (!q) return true;
      const meta = unitMap.get(u.unit_id);
      const traitsText = (meta?.traits || []).join(" ").toLowerCase();
      return (
        u.unit_name.toLowerCase().includes(q) ||
        (meta?.name_en || "").toLowerCase().includes(q) ||
        traitsText.includes(q)
      );
    });

    const mult = sortDir === "asc" ? 1 : -1;
    return [...list].sort((a, b) => {
      if (sortKey === "name") {
        return a.unit_name.localeCompare(b.unit_name, "zh-Hant") * mult;
      }
      const getVal = (x: ExplorerUnitResult) => {
        if (sortKey === "place") {
          return statMode === "bayesian"
            ? x.adj_avg_place ?? x.avg_place
            : x.avg_place;
        }
        if (sortKey === "delta") {
          return statMode === "bayesian" ? x.adj_delta : x.delta;
        }
        if (sortKey === "top4") return x.top4_rate;
        if (sortKey === "win") return x.win_rate;
        return x.play_rate;
      };
      return (getVal(a) - getVal(b)) * mult;
    });
  }, [result?.units, tableSearch, unitMap, sortKey, sortDir, statMode]);

  // 過濾並排序羈絆
  const displayedTraits = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    const list = (result?.traits || []).filter((t) => {
      if (!q) return true;
      const { baseId } = parseTraitMeta(t);
      const meta = traitMap.get(baseId);
      return (
        t.trait_name.toLowerCase().includes(q) ||
        (meta?.name_en || "").toLowerCase().includes(q)
      );
    });

    const mult = sortDir === "asc" ? 1 : -1;
    return [...list].sort((a, b) => {
      if (sortKey === "name") {
        return a.trait_name.localeCompare(b.trait_name, "zh-Hant") * mult;
      }
      const getVal = (x: ExplorerTraitResult) => {
        if (sortKey === "place") {
          return statMode === "bayesian"
            ? x.adj_avg_place ?? x.avg_place
            : x.avg_place;
        }
        if (sortKey === "delta") {
          return statMode === "bayesian" ? x.adj_delta : x.delta;
        }
        if (sortKey === "top4") return x.top4_rate ?? 0;
        if (sortKey === "win") return x.win_rate ?? 0;
        return x.play_rate;
      };
      return (getVal(a) - getVal(b)) * mult;
    });
  }, [result?.traits, tableSearch, traitMap, sortKey, sortDir, statMode]);

  const usesPatreonFeatures = useMemo(() => {
    const hasExcl = filters.some((f) => Boolean(f.exclude));
    return filters.length > 3 || hasExcl || (rankGroup !== 0 && rankGroup !== 1);
  }, [filters, rankGroup]);

  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[336px_minmax(0,1fr)]">
      {/* ==================== 左側欄：tactics.tools 風格條件建構器 ==================== */}
      <aside className="space-y-3 lg:sticky lg:top-4">
        <div className="rounded-2xl border border-slate-800 bg-[#0f1625] p-3.5 shadow-lg">
          {/* 側欄標題與重設 */}
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-sm font-extrabold tracking-tight text-white">
                Explorer 條件
              </span>
              <span
                className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] font-bold ${
                  usesPatreonFeatures && !patreonStatus.connected
                    ? "bg-amber-500/20 text-amber-300"
                    : "bg-slate-800 text-cyan-300"
                }`}
              >
                {patreonStatus.connected
                  ? `${filters.length} 條件`
                  : `${filters.length}/3`}
              </span>
            </div>

            <button
              type="button"
              onClick={resetFilters}
              className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-400 transition hover:bg-slate-800 hover:text-white"
              title="重設為單一預設條件"
            >
              <RotateCcw className="h-3 w-3" />
              <span>重設</span>
            </button>
          </div>

          {/* 分段與最低場數（精簡雙欄） */}
          <div className="mb-3 grid grid-cols-2 gap-2 text-xs">
            <select
              value={rankGroup}
              onChange={(e) => setRankGroup(Number(e.target.value))}
              className="rounded-lg border border-slate-700/80 bg-[#090e19] px-2 py-1.5 text-xs font-medium text-slate-100 focus:border-cyan-500 focus:outline-none"
              aria-label="選擇牌位分段"
            >
              <option value={1}>鑽石+ (Dia+)</option>
              <option value={0}>白金+ (Plat+)</option>
              <option value={2}>大師+ (Master+)</option>
              <option value={3}>宗師+ (GM+)</option>
            </select>

            <select
              value={minGames}
              onChange={(e) => setMinGames(Number(e.target.value))}
              className="rounded-lg border border-slate-700/80 bg-[#090e19] px-2 py-1.5 text-xs font-medium text-slate-100 focus:border-cyan-500 focus:outline-none"
              aria-label="最低樣本場數"
            >
              <option value={20}>樣本 ≥ 20</option>
              <option value={40}>樣本 ≥ 40</option>
              <option value={100}>樣本 ≥ 100</option>
              <option value={300}>樣本 ≥ 300</option>
            </select>
          </div>

          {/* 條件卡片列表 */}
          <div className="space-y-2">
            {filters.map((f, idx) => (
              <div
                key={idx}
                data-testid="explorer-filter-row"
                className={`rounded-xl border p-2.5 transition ${
                  f.exclude
                    ? "border-rose-500/40 bg-rose-950/15"
                    : "border-slate-800 bg-[#090e19]"
                }`}
              >
                {/* 卡片頂部列：包含/排除切換 + 類型切換 + 刪除 */}
                <div className="mb-2 flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => updateFilter(idx, { exclude: !f.exclude })}
                      title={
                        f.exclude
                          ? "點擊改為「包含」"
                          : "點擊改為「排除」（Patreon 功能）"
                      }
                      className={`flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-bold transition ${
                        f.exclude
                          ? "border-rose-500/50 bg-rose-500/20 text-rose-300"
                          : "border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                      }`}
                    >
                      {f.exclude ? (
                        <>
                          <Minus className="h-3 w-3" />
                          <span>排除</span>
                        </>
                      ) : (
                        <>
                          <Plus className="h-3 w-3" />
                          <span>包含</span>
                        </>
                      )}
                    </button>

                    <div className="flex rounded-md bg-slate-900 p-0.5 text-[10px]">
                      {(
                        [
                          { t: "unit", l: "英雄" },
                          { t: "item", l: "裝備" },
                          { t: "trait", l: "羈絆" },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.t}
                          type="button"
                          onClick={() => {
                            if (f.type === opt.t) return;
                            if (opt.t === "unit") {
                              updateFilter(idx, {
                                type: "unit",
                                id: defaultUnitId,
                                star: 0,
                              });
                            } else if (opt.t === "item") {
                              const targetU =
                                filters.find((x) => x.type === "unit")?.id ||
                                defaultUnitId;
                              updateFilter(idx, {
                                type: "item",
                                id: defaultItemId,
                                unit_id: targetU,
                              });
                            } else {
                              updateFilter(idx, {
                                type: "trait",
                                id: catalog.traits[0]?.id || "DA_Bodyguard19",
                                tier: 1,
                              });
                            }
                          }}
                          className={`rounded px-1.5 py-0.5 font-semibold transition ${
                            f.type === opt.t
                              ? "bg-slate-700 text-white"
                              : "text-slate-400 hover:text-slate-200"
                          }`}
                        >
                          {opt.l}
                        </button>
                      ))}
                    </div>
                  </div>

                  {filters.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeFilter(idx)}
                      className="rounded-md p-1 text-slate-500 transition hover:bg-rose-950/50 hover:text-rose-400"
                      title="移除此條件"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {/* 條件內容：英雄 + 內嵌星級快選按鈕 */}
                {f.type === "unit" && (
                  <div className="space-y-2">
                    <SearchableSelect
                      kind="unit"
                      options={catalog.units}
                      value={f.id}
                      onChange={(newId) => updateFilter(idx, { id: newId })}
                      placeholder="選擇英雄..."
                      testId={`explorer-unit-select-${idx}`}
                      className="w-full min-w-0"
                    />
                    <div className="grid grid-cols-4 gap-1">
                      {[
                        { v: 0, l: "任意星" },
                        { v: 1, l: "1★" },
                        { v: 2, l: "2★" },
                        { v: 3, l: "3★" },
                      ].map((s) => {
                        const active = (f.star ?? 0) === s.v;
                        return (
                          <button
                            key={s.v}
                            type="button"
                            onClick={() => updateFilter(idx, { star: s.v })}
                            className={`rounded-lg py-1 text-[11px] font-bold transition ${
                              active
                                ? s.v === 3
                                  ? "bg-amber-400/20 text-amber-300 ring-1 ring-amber-400/60"
                                  : s.v === 2
                                  ? "bg-sky-400/20 text-sky-300 ring-1 ring-sky-400/60"
                                  : "bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-500/50"
                                : "bg-slate-900/90 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
                            }`}
                          >
                            {s.l}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 條件內容：裝備 + 攜帶英雄 */}
                {f.type === "item" && (
                  <div className="space-y-1.5">
                    <SearchableSelect
                      kind="item"
                      options={catalog.items}
                      value={f.id}
                      onChange={(newIid) => updateFilter(idx, { id: newIid })}
                      placeholder="選擇裝備..."
                      testId={`explorer-item-select-${idx}`}
                      className="w-full min-w-0"
                    />
                    <div className="flex items-center gap-1.5">
                      <span className="shrink-0 text-[11px] text-slate-500">
                        裝備於
                      </span>
                      <SearchableSelect
                        kind="unit"
                        options={catalog.units}
                        value={f.unit_id || defaultUnitId}
                        onChange={(newUid) =>
                          updateFilter(idx, { unit_id: newUid })
                        }
                        placeholder="選擇攜帶英雄..."
                        testId={`explorer-item-unit-select-${idx}`}
                        className="w-full min-w-0"
                      />
                    </div>
                  </div>
                )}

                {/* 條件內容：羈絆 + 內嵌階數快選按鈕 */}
                {f.type === "trait" && (
                  <div className="space-y-2">
                    <SearchableSelect
                      kind="trait"
                      options={catalog.traits}
                      value={f.id}
                      onChange={(newTid) => updateFilter(idx, { id: newTid })}
                      placeholder="選擇羈絆..."
                      testId={`explorer-trait-select-${idx}`}
                      className="w-full min-w-0"
                    />
                    <div className="grid grid-cols-4 gap-1">
                      {[1, 2, 3, 4].map((t) => {
                        const active = (f.tier ?? 1) === t;
                        return (
                          <button
                            key={t}
                            type="button"
                            onClick={() => updateFilter(idx, { tier: t })}
                            className={`rounded-lg py-1 text-[11px] font-bold transition ${
                              active
                                ? "bg-indigo-500/25 text-indigo-200 ring-1 ring-indigo-400/60"
                                : "bg-slate-900/90 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
                            }`}
                          >
                            {t} 階
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* 新增條件快捷列 */}
          <div className="mt-3 grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => addFilter("unit")}
              className="flex items-center justify-center gap-1 rounded-lg border border-slate-700/80 bg-slate-800/60 py-1.5 text-[11px] font-semibold text-slate-200 transition hover:border-cyan-500/50 hover:bg-slate-800"
            >
              <Plus className="h-3 w-3 text-cyan-400" />
              <span>英雄</span>
            </button>
            <button
              type="button"
              onClick={() => addFilter("item")}
              className="flex items-center justify-center gap-1 rounded-lg border border-slate-700/80 bg-slate-800/60 py-1.5 text-[11px] font-semibold text-slate-200 transition hover:border-amber-500/50 hover:bg-slate-800"
            >
              <Plus className="h-3 w-3 text-amber-400" />
              <span>裝備</span>
            </button>
            <button
              type="button"
              onClick={() => addFilter("trait")}
              className="flex items-center justify-center gap-1 rounded-lg border border-slate-700/80 bg-slate-800/60 py-1.5 text-[11px] font-semibold text-slate-200 transition hover:border-indigo-500/50 hover:bg-slate-800"
            >
              <Plus className="h-3 w-3 text-indigo-400" />
              <span>羈絆</span>
            </button>
          </div>

          {/* 即時查詢開關 & 手動查詢按鈕 */}
          <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-800/90 pt-3">
            <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-300">
              <input
                type="checkbox"
                checked={autoQuery}
                onChange={(e) => setAutoQuery(e.target.checked)}
                className="rounded accent-cyan-500"
              />
              <span>條件變更自動查詢</span>
            </label>

            <button
              type="button"
              data-testid="run-explorer-btn"
              onClick={() => executeQuery(filters, rankGroup, minGames)}
              disabled={isQuerying || filters.length === 0}
              className="flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-extrabold text-slate-950 transition hover:bg-cyan-400 disabled:opacity-50"
            >
              {isQuerying ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              <span>{isQuerying ? "計算中" : "查詢"}</span>
            </button>
          </div>
        </div>

        {/* 常用查詢書籤（Saved Queries） */}
        <div className="rounded-2xl border border-slate-800 bg-[#0f1625] p-3 text-xs">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-bold text-slate-200">
              <Bookmark className="h-3.5 w-3.5 text-cyan-400" />
              <span>常用書籤</span>
              <span className="font-mono text-[10px] text-slate-500">
                ({bookmarks.length})
              </span>
            </div>
            <button
              type="button"
              onClick={handleSaveBookmark}
              disabled={filters.length === 0}
              className="inline-flex items-center gap-1 rounded-md border border-cyan-500/40 bg-cyan-500/10 px-2 py-0.5 text-[11px] font-semibold text-cyan-300 transition hover:bg-cyan-500/20 disabled:opacity-40"
              title="將目前查詢條件加入書籤"
            >
              <BookmarkPlus className="h-3 w-3" />
              <span>收藏目前條件</span>
            </button>
          </div>
          {bookmarks.length === 0 ? (
            <div className="text-[11px] text-slate-500">
              尚無書籤，設定常用組合後點「收藏目前條件」即可一鍵重查。
            </div>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {bookmarks.map((b) => (
                <span
                  key={b.id}
                  className="inline-flex max-w-full items-center gap-1 rounded-lg border border-slate-700/80 bg-[#090e19] px-2 py-1 text-[11px] text-slate-200"
                >
                  <button
                    type="button"
                    onClick={() => handleLoadBookmark(b)}
                    className="truncate transition hover:text-cyan-300"
                    title={b.label}
                  >
                    {b.label}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteBookmark(b.id)}
                    className="shrink-0 text-slate-500 hover:text-rose-400"
                    title="刪除此書籤"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        {/* 精簡版 Patreon 授權狀態卡片 */}
        <div
          className={`rounded-2xl border p-3 text-xs ${
            patreonStatus.connected
              ? "border-emerald-500/35 bg-emerald-950/15"
              : "border-slate-800 bg-[#0f1625]"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              {patreonStatus.connected ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              ) : (
                <KeyRound className="h-4 w-4 shrink-0 text-amber-400" />
              )}
              <div className="min-w-0">
                <div className="truncate font-bold text-slate-100">
                  {patreonStatus.connected
                    ? `Patreon (${patreonStatus.tier || "已連結"})`
                    : "Patreon 進階授權"}
                </div>
                <div className="truncate text-[10px] text-slate-400">
                  {patreonStatus.connected
                    ? "已解鎖 4+ 條件 / 排除 / 大師+"
                    : "免費 1–3 正向條件 · 登入解鎖更多"}
                </div>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={onConnectPatreon}
                disabled={isAuthenticating}
                className="rounded-lg bg-amber-500/90 px-2.5 py-1 text-[11px] font-bold text-slate-950 transition hover:bg-amber-400 disabled:opacity-50"
              >
                {isAuthenticating
                  ? "登入中..."
                  : patreonStatus.connected
                  ? "重驗"
                  : "連結"}
              </button>
              {patreonStatus.has_storage_state && (
                <button
                  type="button"
                  onClick={onLogoutPatreon}
                  className="rounded-lg border border-slate-700 p-1 text-slate-400 transition hover:border-rose-500/50 hover:text-rose-300"
                  title="清除本機 Patreon Session"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      </aside>

      {/* ==================== 右側主區：總覽指標列 + 高密度可排序數據表 ==================== */}
      <main className="min-w-0 space-y-3">
        {/* 頂部條件摘要與 Base Stats 橫幅 */}
        <section className="rounded-2xl border border-slate-800 bg-[#0f1625] p-4 shadow-lg">
          {/* 條件視覺化 Chips 摘要列 */}
          <div className="mb-3 flex flex-wrap items-center gap-1.5">
            {filters.map((f, idx) => {
              const uOpt =
                f.type === "unit"
                  ? unitMap.get(f.id)
                  : f.type === "item" && f.unit_id
                  ? unitMap.get(f.unit_id)
                  : undefined;
              const iOpt = f.type === "item" ? itemMap.get(f.id) : undefined;
              const tOpt = f.type === "trait" ? traitMap.get(f.id) : undefined;
              const uCostRing = uOpt?.cost ? COST_RING[uOpt.cost] : "";

              return (
                <span
                  key={idx}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs font-semibold ${
                    f.exclude
                      ? "border-rose-500/40 bg-rose-950/30 text-rose-200"
                      : "border-slate-700/90 bg-[#090e19] text-slate-100"
                  }`}
                >
                  {f.exclude && (
                    <span className="rounded bg-rose-500/25 px-1 text-[10px] font-extrabold text-rose-300">
                      NOT
                    </span>
                  )}

                  {f.type === "unit" && (
                    <>
                      {uOpt?.icon && (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={uOpt.icon}
                          alt={uOpt.name}
                          className={`h-5 w-5 rounded object-cover ${
                            uCostRing ? `ring-1 ${uCostRing}` : ""
                          }`}
                        />
                      )}
                      <span>{uOpt?.name || f.id}</span>
                      {f.star && f.star > 0 ? (
                        <span className="font-mono text-[11px] text-amber-300">
                          {"★".repeat(f.star)}
                        </span>
                      ) : null}
                    </>
                  )}

                  {f.type === "item" && (
                    <>
                      {iOpt?.icon && (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={iOpt.icon}
                          alt={iOpt.name}
                          className="h-5 w-5 rounded"
                        />
                      )}
                      <span>{iOpt?.name || f.id}</span>
                      {uOpt && (
                        <span className="flex items-center gap-1 text-[11px] text-slate-400">
                          <span>@</span>
                          {uOpt.icon && (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img
                              src={uOpt.icon}
                              alt={uOpt.name}
                              className="h-4 w-4 rounded object-cover"
                            />
                          )}
                          <span>{uOpt.name}</span>
                        </span>
                      )}
                    </>
                  )}

                  {f.type === "trait" && (
                    <>
                      {tOpt?.icon && (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={tOpt.icon}
                          alt={tOpt.name}
                          className="h-4 w-4 rounded bg-slate-800 p-0.5"
                        />
                      )}
                      <span>
                        {tOpt?.name || f.id} {f.tier || 1}階
                      </span>
                    </>
                  )}

                  {filters.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeFilter(idx)}
                      className="ml-0.5 text-slate-500 transition hover:text-rose-400"
                      title="移除此條件"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </span>
              );
            })}

            {isQuerying && (
              <span className="ml-auto inline-flex items-center gap-1.5 text-[11px] text-cyan-300">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>更新數據中...</span>
              </span>
            )}
          </div>

          {/* Base 統計指標條（4 格精簡排版 + 與上一步條件的 Step Delta 對比） */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-800/90 bg-[#090e19] px-3 py-2">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>Games 場數</span>
                {result?.ok && result.base && prevSnapshot && (
                  <span className="font-mono text-[10px] text-slate-500">
                    {result.base.play_count - prevSnapshot.base.play_count >= 0
                      ? "+"
                      : ""}
                    {(
                      result.base.play_count - prevSnapshot.base.play_count
                    ).toLocaleString()}
                  </span>
                )}
              </div>
              <div className="mt-0.5 font-mono text-lg font-extrabold text-white">
                {result?.ok
                  ? (result.base?.play_count || 0).toLocaleString()
                  : "—"}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800/90 bg-[#090e19] px-3 py-2">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>Avg Place 名次</span>
                {result?.ok &&
                  result.base &&
                  prevSnapshot &&
                  (() => {
                    const diff =
                      result.base.avg_place - prevSnapshot.base.avg_place;
                    if (Math.abs(diff) < 0.005) return null;
                    return (
                      <span
                        className={`font-mono text-[10px] font-bold ${
                          diff < 0 ? "text-emerald-400" : "text-rose-400"
                        }`}
                        title={`上一步：${prevSnapshot.base.avg_place.toFixed(2)}`}
                      >
                        {diff > 0 ? "+" : ""}
                        {diff.toFixed(2)}
                      </span>
                    );
                  })()}
              </div>
              <div
                className={`mt-0.5 font-mono text-lg font-extrabold ${
                  result?.ok && result.base
                    ? getPlaceColor(result.base.avg_place)
                    : "text-slate-500"
                }`}
              >
                {result?.ok && result.base
                  ? result.base.avg_place.toFixed(2)
                  : "—"}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800/90 bg-[#090e19] px-3 py-2">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>Top 4 前四率</span>
                {result?.ok &&
                  result.base &&
                  prevSnapshot &&
                  (() => {
                    const diff =
                      result.base.top4_rate - prevSnapshot.base.top4_rate;
                    if (Math.abs(diff) < 0.05) return null;
                    return (
                      <span
                        className={`font-mono text-[10px] font-bold ${
                          diff > 0 ? "text-emerald-400" : "text-rose-400"
                        }`}
                        title={`上一步：${prevSnapshot.base.top4_rate.toFixed(1)}%`}
                      >
                        {diff > 0 ? "+" : ""}
                        {diff.toFixed(1)}%
                      </span>
                    );
                  })()}
              </div>
              <div className="mt-0.5 font-mono text-lg font-extrabold text-sky-300">
                {result?.ok && result.base
                  ? `${result.base.top4_rate.toFixed(1)}%`
                  : "—"}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800/90 bg-[#090e19] px-3 py-2">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>Win 吃雞率</span>
                {result?.ok &&
                  result.base &&
                  prevSnapshot &&
                  (() => {
                    const diff =
                      result.base.win_rate - prevSnapshot.base.win_rate;
                    if (Math.abs(diff) < 0.05) return null;
                    return (
                      <span
                        className={`font-mono text-[10px] font-bold ${
                          diff > 0 ? "text-emerald-400" : "text-rose-400"
                        }`}
                        title={`上一步：${prevSnapshot.base.win_rate.toFixed(1)}%`}
                      >
                        {diff > 0 ? "+" : ""}
                        {diff.toFixed(1)}%
                      </span>
                    );
                  })()}
              </div>
              <div className="mt-0.5 font-mono text-lg font-extrabold text-amber-300">
                {result?.ok && result.base
                  ? `${result.base.win_rate.toFixed(1)}%`
                  : "—"}
              </div>
            </div>
          </div>

          {prevSnapshot && (
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
              <span className="truncate">
                對比上一步：
                <span className="ml-1 text-slate-300">
                  {buildQueryLabel(prevSnapshot.filters)}
                </span>
                <span className="ml-1.5 font-mono text-slate-500">
                  ({prevSnapshot.base.avg_place.toFixed(2)} 名)
                </span>
              </span>
              <button
                type="button"
                onClick={handleUndoStep}
                className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] text-slate-300 transition hover:border-cyan-500/50 hover:text-cyan-300"
              >
                <Undo2 className="h-3 w-3" />
                <span>返回上一步</span>
              </button>
            </div>
          )}
        </section>

        {/* 錯誤 / Patreon 提示橫幅 */}
        {result && !result.ok && (
          <div className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-amber-500/40 bg-amber-950/25 p-4 text-xs text-amber-200 sm:flex-row sm:items-center">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
              <div className="whitespace-pre-line leading-relaxed">
                {result.error}
              </div>
            </div>
            {result.requires_patreon && (
              <button
                type="button"
                onClick={onConnectPatreon}
                className="shrink-0 rounded-lg bg-amber-400 px-3.5 py-2 font-bold text-slate-950 hover:bg-amber-300"
              >
                連結 Patreon 解鎖
              </button>
            )}
          </div>
        )}

        {/* 初始空狀態（僅當關閉自動查詢且尚未查過） */}
        {!result && !isQuerying && (
          <div className="flex items-center justify-center gap-2 rounded-2xl border border-dashed border-slate-800 bg-[#0d1320] py-14 text-xs text-slate-400">
            <Sparkles className="h-4 w-4 text-cyan-400" />
            <span>設定左側條件後點擊「查詢」，即可檢視裝備、英雄與羈絆交叉統計。</span>
          </div>
        )}

        {/* 主數據表卡片 */}
        {result?.ok && (
          <section
            className={`rounded-2xl border border-slate-800 bg-[#0f1625] shadow-lg transition-opacity ${
              isQuerying ? "opacity-65" : "opacity-100"
            }`}
          >
            {/* 分頁列 + 貝氏/原始數值切換 */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 pt-3">
              <div className="flex items-center gap-1">
                {(
                  [
                    {
                      key: "items",
                      label: "裝備 Items",
                      count: displayedItems.length,
                    },
                    {
                      key: "units",
                      label: "英雄 Units",
                      count: displayedUnits.length,
                    },
                    {
                      key: "traits",
                      label: "羈絆 Traits",
                      count: displayedTraits.length,
                    },
                  ] as const
                ).map((tab) => {
                  const active = resultTab === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setResultTab(tab.key)}
                      className={`relative px-3.5 pb-2.5 pt-1 text-xs font-bold transition ${
                        active
                          ? "text-cyan-300"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span
                        className={`ml-1.5 rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
                          active
                            ? "bg-cyan-500/20 text-cyan-200"
                            : "bg-slate-800 text-slate-400"
                        }`}
                      >
                        {tab.count}
                      </span>
                      {active && (
                        <span className="absolute inset-x-1 bottom-0 h-0.5 rounded-full bg-cyan-400" />
                      )}
                    </button>
                  );
                })}
              </div>

              {/* 數值模式：貝氏修正 vs tactics.tools 原始 Delta */}
              <div className="mb-2 flex items-center rounded-lg border border-slate-800 bg-[#090e19] p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setStatMode("bayesian")}
                  title="加入 m=100 貝氏平滑收縮，過濾小樣本極端值"
                  className={`rounded-md px-2 py-1 font-semibold transition ${
                    statMode === "bayesian"
                      ? "bg-cyan-500/20 text-cyan-200"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  貝氏修正
                </button>
                <button
                  type="button"
                  onClick={() => setStatMode("raw")}
                  title="顯示與 tactics.tools 官網一致的原始平均名次與 Delta"
                  className={`rounded-md px-2 py-1 font-semibold transition ${
                    statMode === "raw"
                      ? "bg-cyan-500/20 text-cyan-200"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  原始數值
                </button>
              </div>
            </div>

            {/* 表格工具列：即時搜尋 + 裝備專屬快篩 */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 bg-[#0b111e] px-4 py-2.5">
              <div className="relative min-w-[200px] flex-1 sm:max-w-[260px]">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500" />
                <input
                  type="text"
                  value={tableSearch}
                  onChange={(e) => setTableSearch(e.target.value)}
                  placeholder={
                    resultTab === "items"
                      ? "篩選裝備或英雄名稱..."
                      : resultTab === "units"
                      ? "篩選英雄名稱或羈絆..."
                      : "篩選羈絆名稱..."
                  }
                  className="w-full rounded-lg border border-slate-700/80 bg-[#090e19] py-1.5 pl-8 pr-7 text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
                {tableSearch && (
                  <button
                    type="button"
                    onClick={() => setTableSearch("")}
                    className="absolute right-2 top-2 text-slate-400 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {resultTab === "items" ? (
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <div className="flex items-center gap-1 rounded-lg bg-[#090e19] p-0.5">
                    {ITEM_CAT_PILLS.map((pill) => (
                      <button
                        key={pill.key}
                        type="button"
                        onClick={() => setItemCatFilter(pill.key)}
                        className={`rounded-md px-2 py-1 font-semibold transition ${
                          itemCatFilter === pill.key
                            ? "bg-slate-700 text-white"
                            : "text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        {pill.label}
                      </button>
                    ))}
                  </div>

                  {focusUnitCount > 0 && (
                    <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-800 bg-[#090e19] px-2.5 py-1 text-slate-300">
                      <input
                        type="checkbox"
                        checked={onlyFocusUnitItems}
                        onChange={(e) =>
                          setOnlyFocusUnitItems(e.target.checked)
                        }
                        className="rounded accent-cyan-500"
                      />
                      <span>只看查詢英雄</span>
                    </label>
                  )}
                </div>
              ) : (
                <div className="text-[11px] text-slate-500">
                  提示：點擊右側 <span className="font-mono text-emerald-400">+</span> /{" "}
                  <span className="font-mono text-rose-400">−</span> 可直接加入或排除條件下鑽
                </div>
              )}
            </div>

            {/* 統一的高密度可排序數據表 */}
            <div className="overflow-x-auto">
              <table className="w-full min-w-[660px] text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 bg-[#0c1220] text-[11px] uppercase tracking-wider text-slate-400">
                    {resultTab === "items" && showUnitColInItems && (
                      <th className="px-3 py-2.5 font-semibold">英雄</th>
                    )}
                    <th className="px-3 py-2.5 font-semibold">
                      <button
                        type="button"
                        onClick={() => handleSort("name")}
                        className="inline-flex items-center gap-1 hover:text-white"
                      >
                        <span>
                          {resultTab === "items"
                            ? "裝備"
                            : resultTab === "units"
                            ? "英雄"
                            : "羈絆"}
                        </span>
                        {renderSortIcon("name")}
                      </button>
                    </th>
                    <th className="px-3 py-2.5 text-right font-semibold">
                      <button
                        type="button"
                        onClick={() => handleSort("place")}
                        className="inline-flex items-center gap-1 hover:text-white"
                      >
                        <span>
                          {statMode === "bayesian" ? "貝氏名次" : "Avg Place"}
                        </span>
                        {renderSortIcon("place")}
                      </button>
                    </th>
                    <th className="px-3 py-2.5 text-right font-semibold">
                      <button
                        type="button"
                        onClick={() => handleSort("delta")}
                        className="inline-flex items-center gap-1 hover:text-white"
                      >
                        <span>Delta</span>
                        {renderSortIcon("delta")}
                      </button>
                    </th>
                    <th className="px-3 py-2.5 text-right font-semibold">
                      <button
                        type="button"
                        onClick={() => handleSort("top4")}
                        className="inline-flex items-center gap-1 hover:text-white"
                      >
                        <span>Top 4</span>
                        {renderSortIcon("top4")}
                      </button>
                    </th>
                    <th className="px-3 py-2.5 text-right font-semibold">
                      <button
                        type="button"
                        onClick={() => handleSort("win")}
                        className="inline-flex items-center gap-1 hover:text-white"
                      >
                        <span>Win</span>
                        {renderSortIcon("win")}
                      </button>
                    </th>
                    <th className="px-3 py-2.5 text-right font-semibold">
                      <button
                        type="button"
                        onClick={() => handleSort("play_rate")}
                        className="inline-flex items-center gap-1 hover:text-white"
                      >
                        <span>頻率 / 場數</span>
                        {renderSortIcon("play_rate")}
                      </button>
                    </th>
                    <th className="w-[74px] px-3 py-2.5 text-center font-semibold">
                      篩選
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-800/60">
                  {/* ===== TAB 1: ITEMS ===== */}
                  {resultTab === "items" &&
                    (displayedItems.length === 0 ? (
                      <tr>
                        <td
                          colSpan={showUnitColInItems ? 8 : 7}
                          className="py-10 text-center text-xs text-slate-500"
                        >
                          此條件下沒有符合的裝備數據（可嘗試降低最低樣本數或取消「只看查詢英雄」）
                        </td>
                      </tr>
                    ) : (
                      displayedItems.map((it) => {
                        const uMeta = unitMap.get(it.unit_id);
                        const costRing = uMeta?.cost
                          ? COST_RING[uMeta.cost]
                          : "";
                        const catBadge = ITEM_CAT_BADGE[it.item_category];
                        const placeVal =
                          statMode === "bayesian"
                            ? it.adj_avg_place
                            : it.avg_place;
                        const deltaVal =
                          statMode === "bayesian" ? it.adj_delta : it.delta;
                        const state = findFilterState({
                          type: "item",
                          id: it.item_id,
                          unit_id: it.unit_id,
                        });

                        return (
                          <tr
                            key={`${it.unit_id}-${it.item_id}`}
                            className={`transition hover:bg-slate-800/45 ${
                              state === "include"
                                ? "bg-emerald-950/15"
                                : state === "exclude"
                                ? "bg-rose-950/15"
                                : ""
                            }`}
                          >
                            {showUnitColInItems && (
                              <td className="px-3 py-2">
                                <div className="flex items-center gap-2">
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img
                                    src={it.unit_icon}
                                    alt={it.unit_name}
                                    className={`h-6 w-6 rounded object-cover ${
                                      costRing ? `ring-1 ${costRing}` : ""
                                    }`}
                                    loading="lazy"
                                  />
                                  <span className="font-medium text-slate-200">
                                    {it.unit_name}
                                  </span>
                                </div>
                              </td>
                            )}
                            <td className="px-3 py-2">
                              <div className="flex items-center gap-2.5">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={it.item_icon}
                                  alt={it.item_name}
                                  className="h-7 w-7 rounded ring-1 ring-slate-700/80"
                                  loading="lazy"
                                />
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <span className="truncate font-bold text-slate-100">
                                      {it.item_name}
                                    </span>
                                    {catBadge &&
                                      it.item_category !== "craftable" && (
                                        <span
                                          className={`rounded border px-1 py-0.2 text-[10px] ${catBadge.cls}`}
                                        >
                                          {catBadge.label}
                                        </span>
                                      )}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td
                              className={`px-3 py-2 text-right font-mono font-bold ${getPlaceColor(
                                placeVal
                              )}`}
                            >
                              {placeVal.toFixed(2)}
                            </td>
                            <td
                              className={`px-3 py-2 text-right font-mono ${getDeltaColor(
                                deltaVal
                              )}`}
                            >
                              {formatDelta(deltaVal)}
                            </td>
                            <td className="px-3 py-2 text-right font-mono text-slate-200">
                              {it.top4_rate.toFixed(1)}%
                            </td>
                            <td className="px-3 py-2 text-right font-mono text-slate-300">
                              {it.win_rate.toFixed(1)}%
                            </td>
                            <td className="px-3 py-2 text-right font-mono">
                              <div className="text-slate-200">
                                {it.play_rate.toFixed(1)}%
                                <span className="ml-1 text-[10px] text-slate-500">
                                  ({it.play_count.toLocaleString()})
                                </span>
                              </div>
                              <div className="ml-auto mt-1 h-1 w-20 overflow-hidden rounded-full bg-slate-800">
                                <div
                                  className="h-full rounded-full bg-cyan-500/70"
                                  style={{
                                    width: `${Math.min(100, it.play_rate)}%`,
                                  }}
                                />
                              </div>
                            </td>
                            <td className="px-3 py-2">
                              <div className="flex items-center justify-center gap-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    toggleDrilldownFilter(
                                      {
                                        type: "item",
                                        id: it.item_id,
                                        unit_id: it.unit_id,
                                      },
                                      false
                                    )
                                  }
                                  title="加入此裝備為查詢條件"
                                  className={`flex h-6 w-6 items-center justify-center rounded-md border transition ${
                                    state === "include"
                                      ? "border-emerald-400 bg-emerald-500/25 text-emerald-300"
                                      : "border-slate-700 bg-slate-900 text-slate-400 hover:border-emerald-500/60 hover:text-emerald-300"
                                  }`}
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    toggleDrilldownFilter(
                                      {
                                        type: "item",
                                        id: it.item_id,
                                        unit_id: it.unit_id,
                                      },
                                      true
                                    )
                                  }
                                  title="排除此裝備（Patreon）"
                                  className={`flex h-6 w-6 items-center justify-center rounded-md border transition ${
                                    state === "exclude"
                                      ? "border-rose-400 bg-rose-500/25 text-rose-300"
                                      : "border-slate-700 bg-slate-900 text-slate-400 hover:border-rose-500/60 hover:text-rose-300"
                                  }`}
                                >
                                  <Minus className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    ))}

                  {/* ===== TAB 2: UNITS ===== */}
                  {resultTab === "units" &&
                    (displayedUnits.length === 0 ? (
                      <tr>
                        <td
                          colSpan={7}
                          className="py-10 text-center text-xs text-slate-500"
                        >
                          此條件下沒有符合的協同英雄數據
                        </td>
                      </tr>
                    ) : (
                      displayedUnits.map((u) => {
                        const uMeta = unitMap.get(u.unit_id);
                        const costRing = uMeta?.cost
                          ? COST_RING[uMeta.cost]
                          : "";
                        const placeVal =
                          statMode === "bayesian"
                            ? u.adj_avg_place ?? u.avg_place
                            : u.avg_place;
                        const deltaVal =
                          statMode === "bayesian" ? u.adj_delta : u.delta;
                        const state = findFilterState({
                          type: "unit",
                          id: u.unit_id,
                        });

                        return (
                          <tr
                            key={u.unit_id}
                            className={`transition hover:bg-slate-800/45 ${
                              state === "include"
                                ? "bg-emerald-950/15"
                                : state === "exclude"
                                ? "bg-rose-950/15"
                                : ""
                            }`}
                          >
                            <td className="px-3 py-2">
                              <div className="flex items-center gap-2.5">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={u.unit_icon}
                                  alt={u.unit_name}
                                  className={`h-7 w-7 rounded-md object-cover ${
                                    costRing
                                      ? `ring-2 ${costRing}`
                                      : "ring-1 ring-slate-700"
                                  }`}
                                  loading="lazy"
                                />
                                <div className="min-w-0">
                                  <div className="truncate font-bold text-slate-100">
                                    {u.unit_name}
                                  </div>
                                  {uMeta?.traits && uMeta.traits.length > 0 && (
                                    <div className="truncate text-[10px] text-slate-500">
                                      {uMeta.traits.join(" · ")}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </td>
                            <td
                              className={`px-3 py-2 text-right font-mono font-bold ${getPlaceColor(
                                placeVal
                              )}`}
                            >
                              {placeVal.toFixed(2)}
                            </td>
                            <td
                              className={`px-3 py-2 text-right font-mono ${getDeltaColor(
                                deltaVal
                              )}`}
                            >
                              {formatDelta(deltaVal)}
                            </td>
                            <td className="px-3 py-2 text-right font-mono text-slate-200">
                              {u.top4_rate.toFixed(1)}%
                            </td>
                            <td className="px-3 py-2 text-right font-mono text-slate-300">
                              {u.win_rate.toFixed(1)}%
                            </td>
                            <td className="px-3 py-2 text-right font-mono">
                              <div className="text-slate-200">
                                {u.play_rate.toFixed(1)}%
                                <span className="ml-1 text-[10px] text-slate-500">
                                  ({u.play_count.toLocaleString()})
                                </span>
                              </div>
                              <div className="ml-auto mt-1 h-1 w-20 overflow-hidden rounded-full bg-slate-800">
                                <div
                                  className="h-full rounded-full bg-cyan-500/70"
                                  style={{
                                    width: `${Math.min(100, u.play_rate)}%`,
                                  }}
                                />
                              </div>
                            </td>
                            <td className="px-3 py-2">
                              <div className="flex items-center justify-center gap-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    toggleDrilldownFilter(
                                      {
                                        type: "unit",
                                        id: u.unit_id,
                                        star: 0,
                                      },
                                      false
                                    )
                                  }
                                  title="加入此英雄為查詢條件"
                                  className={`flex h-6 w-6 items-center justify-center rounded-md border transition ${
                                    state === "include"
                                      ? "border-emerald-400 bg-emerald-500/25 text-emerald-300"
                                      : "border-slate-700 bg-slate-900 text-slate-400 hover:border-emerald-500/60 hover:text-emerald-300"
                                  }`}
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    toggleDrilldownFilter(
                                      {
                                        type: "unit",
                                        id: u.unit_id,
                                        star: 0,
                                      },
                                      true
                                    )
                                  }
                                  title="排除此英雄（Patreon）"
                                  className={`flex h-6 w-6 items-center justify-center rounded-md border transition ${
                                    state === "exclude"
                                      ? "border-rose-400 bg-rose-500/25 text-rose-300"
                                      : "border-slate-700 bg-slate-900 text-slate-400 hover:border-rose-500/60 hover:text-rose-300"
                                  }`}
                                >
                                  <Minus className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    ))}

                  {/* ===== TAB 3: TRAITS ===== */}
                  {resultTab === "traits" &&
                    (displayedTraits.length === 0 ? (
                      <tr>
                        <td
                          colSpan={7}
                          className="py-10 text-center text-xs text-slate-500"
                        >
                          此條件下沒有符合的協同羈絆數據
                        </td>
                      </tr>
                    ) : (
                      displayedTraits.map((t) => {
                        const { baseId, tier } = parseTraitMeta(t);
                        const tMeta = traitMap.get(baseId);
                        const iconUrl = t.trait_icon || tMeta?.icon;
                        const placeVal =
                          statMode === "bayesian"
                            ? t.adj_avg_place ?? t.avg_place
                            : t.avg_place;
                        const deltaVal =
                          statMode === "bayesian" ? t.adj_delta : t.delta;
                        const state = findFilterState({
                          type: "trait",
                          id: baseId,
                        });

                        return (
                          <tr
                            key={t.trait_id}
                            className={`transition hover:bg-slate-800/45 ${
                              state === "include"
                                ? "bg-emerald-950/15"
                                : state === "exclude"
                                ? "bg-rose-950/15"
                                : ""
                            }`}
                          >
                            <td className="px-3 py-2">
                              <div className="flex items-center gap-2.5">
                                {iconUrl ? (
                                  /* eslint-disable-next-line @next/next/no-img-element */
                                  <img
                                    src={iconUrl}
                                    alt={t.trait_name}
                                    className="h-7 w-7 rounded-md bg-slate-800/90 p-1 ring-1 ring-slate-700"
                                    loading="lazy"
                                  />
                                ) : (
                                  <div className="flex h-7 w-7 items-center justify-center rounded-md bg-slate-800 text-[10px] font-bold text-indigo-300">
                                    {tier}
                                  </div>
                                )}
                                <span className="font-bold text-slate-100">
                                  {t.trait_name}
                                </span>
                              </div>
                            </td>
                            <td
                              className={`px-3 py-2 text-right font-mono font-bold ${getPlaceColor(
                                placeVal
                              )}`}
                            >
                              {placeVal.toFixed(2)}
                            </td>
                            <td
                              className={`px-3 py-2 text-right font-mono ${getDeltaColor(
                                deltaVal
                              )}`}
                            >
                              {formatDelta(deltaVal)}
                            </td>
                            <td className="px-3 py-2 text-right font-mono text-slate-200">
                              {t.top4_rate !== undefined
                                ? `${t.top4_rate.toFixed(1)}%`
                                : "—"}
                            </td>
                            <td className="px-3 py-2 text-right font-mono text-slate-300">
                              {t.win_rate !== undefined
                                ? `${t.win_rate.toFixed(1)}%`
                                : "—"}
                            </td>
                            <td className="px-3 py-2 text-right font-mono">
                              <div className="text-slate-200">
                                {t.play_rate.toFixed(1)}%
                                <span className="ml-1 text-[10px] text-slate-500">
                                  ({t.play_count.toLocaleString()})
                                </span>
                              </div>
                              <div className="ml-auto mt-1 h-1 w-20 overflow-hidden rounded-full bg-slate-800">
                                <div
                                  className="h-full rounded-full bg-indigo-400/75"
                                  style={{
                                    width: `${Math.min(100, t.play_rate)}%`,
                                  }}
                                />
                              </div>
                            </td>
                            <td className="px-3 py-2">
                              <div className="flex items-center justify-center gap-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    toggleDrilldownFilter(
                                      {
                                        type: "trait",
                                        id: baseId,
                                        tier,
                                      },
                                      false
                                    )
                                  }
                                  title="加入此羈絆為查詢條件"
                                  className={`flex h-6 w-6 items-center justify-center rounded-md border transition ${
                                    state === "include"
                                      ? "border-emerald-400 bg-emerald-500/25 text-emerald-300"
                                      : "border-slate-700 bg-slate-900 text-slate-400 hover:border-emerald-500/60 hover:text-emerald-300"
                                  }`}
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    toggleDrilldownFilter(
                                      {
                                        type: "trait",
                                        id: baseId,
                                        tier,
                                      },
                                      true
                                    )
                                  }
                                  title="排除此羈絆（Patreon）"
                                  className={`flex h-6 w-6 items-center justify-center rounded-md border transition ${
                                    state === "exclude"
                                      ? "border-rose-400 bg-rose-500/25 text-rose-300"
                                      : "border-slate-700 bg-slate-900 text-slate-400 hover:border-rose-500/60 hover:text-rose-300"
                                  }`}
                                >
                                  <Minus className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
