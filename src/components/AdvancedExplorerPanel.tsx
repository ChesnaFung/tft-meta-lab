"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  KeyRound,
  Plus,
  Trash2,
  Play,
  LogOut,
  CheckCircle2,
  AlertCircle,
  Microscope,
  Sparkles,
} from "lucide-react";
import {
  ExplorerCatalog,
  ExplorerFilterInput,
  ExplorerQueryResponse,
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

export default function AdvancedExplorerPanel({
  catalog,
  patreonStatus,
  onConnectPatreon,
  onLogoutPatreon,
  isAuthenticating,
  externalSeedFilters,
}: AdvancedExplorerPanelProps) {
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
    { type: "unit", id: defaultUnitId, star: 3, exclude: false },
    {
      type: "item",
      id: defaultItemId,
      unit_id: defaultUnitId,
      exclude: false,
    },
  ]);
  const [rankGroup, setRankGroup] = useState<number>(1);
  const [minGames, setMinGames] = useState<number>(40);
  const [isQuerying, setIsQuerying] = useState<boolean>(false);
  const [result, setResult] = useState<ExplorerQueryResponse | null>(null);
  const [resultTab, setResultTab] = useState<"items" | "units" | "traits">(
    "items"
  );
  const [onlyFocusUnitItems, setOnlyFocusUnitItems] = useState<boolean>(true);
  const [itemCatFilter, setItemCatFilter] = useState<"all" | ItemCategory>(
    "all"
  );

  const executeQuery = useCallback(
    async (targetFilters: ExplorerFilterInput[], rg: number, mg: number) => {
      if (targetFilters.length === 0) return;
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
        });
        const json: ExplorerQueryResponse = await res.json();
        setResult(json);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "查詢發生網路錯誤";
        setResult({ ok: false, error: msg });
      } finally {
        setIsQuerying(false);
      }
    },
    [catalog.patch_id]
  );

  // 當從「陣容出裝抽屜」或「全服裝備反查器」點擊跳轉過來時，自動載入該英雄/裝備條件並立即查詢
  useEffect(() => {
    if (externalSeedFilters && externalSeedFilters.length > 0) {
      setFilters(externalSeedFilters);
      executeQuery(externalSeedFilters, rankGroup, minGames);
    }
  }, [externalSeedFilters, executeQuery, rankGroup, minGames]);

  const addFilter = (type: "unit" | "item" | "trait") => {
    const firstSelectedUnit =
      filters.find((f) => f.type === "unit")?.id || defaultUnitId;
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
    setFilters((prev) => prev.filter((_, i) => i !== index));
  };

  const displayedItems = useMemo(() => {
    const list = result?.items || [];
    return list.filter((it) => {
      if (onlyFocusUnitItems && !it.is_focus_unit) return false;
      if (itemCatFilter !== "all" && it.item_category !== itemCatFilter)
        return false;
      return true;
    });
  }, [result?.items, onlyFocusUnitItems, itemCatFilter]);

  return (
    <div className="space-y-5">
      {/* Patreon 本地授權狀態橫幅 */}
      <section
        className={`flex flex-col justify-between gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center ${
          patreonStatus.connected
            ? "border-emerald-500/40 bg-emerald-950/20"
            : "border-indigo-500/35 bg-[#11172a]"
        }`}
      >
        <div className="flex items-start gap-3">
          <div
            className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
              patreonStatus.connected
                ? "bg-emerald-500/20 text-emerald-300"
                : "bg-indigo-500/20 text-indigo-300"
            }`}
          >
            {patreonStatus.connected ? (
              <CheckCircle2 className="h-5 w-5" />
            ) : (
              <KeyRound className="h-5 w-5" />
            )}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-white">
                {patreonStatus.connected
                  ? `✅ 已連結 Patreon 訂閱（方案：${patreonStatus.tier || "Patron"}）`
                  : "Patreon 進階探索器本地安全授權"}
              </h3>
              <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
                {patreonStatus.connected
                  ? "已解鎖 4+ 無限條件、排除條件與高分段查詢"
                  : "未連結時仍可免費極速查詢 1–3 個正向條件"}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              點擊右側按鈕會開啟你電腦本機的 Chrome 視窗前往官方{" "}
              <code className="rounded bg-slate-800 px-1">
                tactics.tools/patreon
              </code>{" "}
              由你親手安全登入，程式絕不經手密碼；授權 Session 僅存於本機{" "}
              <code className="rounded bg-slate-800 px-1">data/.auth/</code>。
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onConnectPatreon}
            disabled={isAuthenticating}
            className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-4 py-2 text-xs font-bold text-slate-950 shadow-md shadow-amber-500/20 transition hover:brightness-110 disabled:opacity-50"
          >
            <KeyRound className="h-3.5 w-3.5" />
            <span>
              {isAuthenticating
                ? "等待瀏覽器完成登入..."
                : patreonStatus.connected
                ? "重新驗證 Patreon"
                : "🔐 連結 Patreon 帳號"}
            </span>
          </button>
          {patreonStatus.has_storage_state && (
            <button
              type="button"
              onClick={onLogoutPatreon}
              className="flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs text-slate-300 transition hover:border-rose-500/50 hover:text-rose-300"
              title="清除本機保存的 Patreon Session"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>清除</span>
            </button>
          )}
        </div>
      </section>

      {/* 多條件建立器 (Multi-Filter Query Builder) */}
      <section className="rounded-2xl border border-slate-800 bg-[#101726] p-5 shadow-lg">
        <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-white">
              <Microscope className="h-4 w-4 text-cyan-400" />
              <span>多條件控制變數探索器（Conditional Item & Synergy Explorer）</span>
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              實戰用法：先選定主 C 英雄（可鎖定 2★/3★）＋ 身上已合出的 1~2 件裝，一鍵精算「第三件配哪件成裝或神器 Delta 最強」！
            </p>
          </div>

          {/* 分段與最低樣本設定 */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={rankGroup}
              onChange={(e) => setRankGroup(Number(e.target.value))}
              className="rounded-lg border border-slate-700 bg-[#0b101c] px-2.5 py-1.5 text-white focus:border-cyan-500 focus:outline-none"
              aria-label="選擇牌位分段"
            >
              <option value={1}>鑽石+ (Diamond+)</option>
              <option value={0}>白金+ (Platinum+)</option>
              <option value={2}>大師+ (Master+ · Patreon)</option>
              <option value={3}>宗師王者+ (GM+ · Patreon)</option>
            </select>

            <select
              value={minGames}
              onChange={(e) => setMinGames(Number(e.target.value))}
              className="rounded-lg border border-slate-700 bg-[#0b101c] px-2.5 py-1.5 text-white focus:border-cyan-500 focus:outline-none"
              aria-label="最低樣本場數"
            >
              <option value={20}>最低 20 場</option>
              <option value={40}>最低 40 場 (推薦)</option>
              <option value={100}>最低 100 場</option>
              <option value={300}>最低 300 場</option>
            </select>
          </div>
        </div>

        {/* 條件列表 */}
        <div className="space-y-2.5">
          {filters.map((f, idx) => (
            <div
              key={idx}
              data-testid="explorer-filter-row"
              className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-800 bg-[#0b101c] p-3 text-xs"
            >
              <span className="rounded bg-slate-800 px-2 py-1 font-mono font-bold text-cyan-300">
                條件 #{idx + 1}
              </span>

              {/* 包含 / 排除 (Patreon 進階功能) */}
              <select
                value={f.exclude ? "exclude" : "include"}
                onChange={(e) =>
                  updateFilter(idx, { exclude: e.target.value === "exclude" })
                }
                className={`rounded-lg border px-2.5 py-1.5 font-semibold focus:outline-none ${
                  f.exclude
                    ? "border-rose-500/50 bg-rose-950/40 text-rose-300"
                    : "border-slate-700 bg-slate-900 text-emerald-300"
                }`}
              >
                <option value="include">包含 (場上有)</option>
                <option value="exclude">排除 (場上無 · Patreon)</option>
              </select>

              {/* 條件種類 */}
              <select
                value={f.type}
                onChange={(e) => {
                  const newType = e.target.value as "unit" | "item" | "trait";
                  if (newType === "unit") {
                    updateFilter(idx, {
                      type: "unit",
                      id: defaultUnitId,
                      star: 0,
                    });
                  } else if (newType === "item") {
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
                className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white focus:outline-none"
              >
                <option value="unit">英雄與星級</option>
                <option value="item">指定英雄帶裝</option>
                <option value="trait">羈絆與階數</option>
              </select>

              {/* 動態目標選擇器（視覺化縮圖 + 即時搜尋 + 費用/分類快篩） */}
              {f.type === "unit" && (
                <>
                  <SearchableSelect
                    kind="unit"
                    options={catalog.units}
                    value={f.id}
                    onChange={(newId) => updateFilter(idx, { id: newId })}
                    placeholder="選擇英雄..."
                    testId={`explorer-unit-select-${idx}`}
                  />
                  <select
                    value={f.star ?? 0}
                    onChange={(e) =>
                      updateFilter(idx, { star: Number(e.target.value) })
                    }
                    className="rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-amber-300 focus:outline-none"
                  >
                    <option value={0}>任意星級</option>
                    <option value={1}>1 星 (★)</option>
                    <option value={2}>2 星 (★★)</option>
                    <option value={3}>3 星 (★★★)</option>
                  </select>
                </>
              )}

              {f.type === "item" && (
                <>
                  <span className="text-slate-400">攜帶英雄：</span>
                  <SearchableSelect
                    kind="unit"
                    options={catalog.units}
                    value={f.unit_id || defaultUnitId}
                    onChange={(newUid) =>
                      updateFilter(idx, { unit_id: newUid })
                    }
                    placeholder="選擇攜帶英雄..."
                    testId={`explorer-item-unit-select-${idx}`}
                  />
                  <span className="text-slate-400">已裝備：</span>
                  <SearchableSelect
                    kind="item"
                    options={catalog.items}
                    value={f.id}
                    onChange={(newIid) => updateFilter(idx, { id: newIid })}
                    placeholder="選擇裝備..."
                    testId={`explorer-item-select-${idx}`}
                  />
                </>
              )}

              {f.type === "trait" && (
                <>
                  <SearchableSelect
                    kind="trait"
                    options={catalog.traits}
                    value={f.id}
                    onChange={(newTid) => updateFilter(idx, { id: newTid })}
                    placeholder="選擇羈絆..."
                    testId={`explorer-trait-select-${idx}`}
                  />
                  <select
                    value={f.tier ?? 1}
                    onChange={(e) =>
                      updateFilter(idx, { tier: Number(e.target.value) })
                    }
                    className="rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-200 focus:outline-none"
                  >
                    <option value={1}>第 1 階 (銅/基礎)</option>
                    <option value={2}>第 2 階 (銀/進階)</option>
                    <option value={3}>第 3 階 (金/高階)</option>
                    <option value={4}>第 4 階 (彩/大成)</option>
                  </select>
                </>
              )}

              {filters.length > 1 && (
                <button
                  type="button"
                  onClick={() => removeFilter(idx)}
                  className="ml-auto rounded-lg p-1.5 text-slate-500 transition hover:bg-rose-950/40 hover:text-rose-400"
                  title="刪除此條件"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          ))}
        </div>

        {/* 新增條件按鈕與立即執行查詢 */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => addFilter("unit")}
              className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-600"
            >
              <Plus className="h-3.5 w-3.5 text-cyan-400" />
              <span>加英雄條件</span>
            </button>
            <button
              type="button"
              onClick={() => addFilter("item")}
              className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-600"
            >
              <Plus className="h-3.5 w-3.5 text-amber-400" />
              <span>加已帶裝備</span>
            </button>
            <button
              type="button"
              onClick={() => addFilter("trait")}
              className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-600"
            >
              <Plus className="h-3.5 w-3.5 text-indigo-400" />
              <span>加羈絆條件</span>
            </button>
          </div>

          <button
            type="button"
            data-testid="run-explorer-btn"
            onClick={() => executeQuery(filters, rankGroup, minGames)}
            disabled={isQuerying || filters.length === 0}
            className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-400 px-5 py-2 text-xs font-extrabold text-slate-950 shadow-md shadow-cyan-500/25 transition hover:brightness-110 disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            <span>{isQuerying ? "正在精算交叉統計..." : "立即查詢條件數據"}</span>
          </button>
        </div>
      </section>

      {/* 查詢結果展示區 */}
      {result && (
        <section className="rounded-2xl border border-slate-800 bg-[#101726] p-5 shadow-lg">
          {!result.ok ? (
            <div className="flex flex-col items-start justify-between gap-4 rounded-xl border border-amber-500/40 bg-amber-950/25 p-4 text-xs text-amber-200 sm:flex-row sm:items-center">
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
                  🔐 立即連結 Patreon 解鎖
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-5">
              {/* 條件基準勝率指標列 */}
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-800 bg-[#0b101c] p-4 sm:grid-cols-4">
                <div>
                  <div className="text-xs text-slate-400">符合條件總場數</div>
                  <div className="mt-1 font-mono text-xl font-extrabold text-white">
                    {(result.base?.play_count || 0).toLocaleString()}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-400">條件基準平均名次</div>
                  <div className="mt-1 font-mono text-xl font-extrabold text-emerald-300">
                    {result.base?.avg_place.toFixed(2)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-400">條件前四率</div>
                  <div className="mt-1 font-mono text-xl font-extrabold text-sky-300">
                    {result.base?.top4_rate.toFixed(1)}%
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-400">條件吃雞率</div>
                  <div className="mt-1 font-mono text-xl font-extrabold text-amber-300">
                    {result.base?.win_rate.toFixed(1)}%
                  </div>
                </div>
              </div>

              {/* 子視圖切換：最佳配搭裝備 / 協同英雄 / 協同羈絆 */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setResultTab("items")}
                    className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                      resultTab === "items"
                        ? "bg-cyan-500 text-slate-950"
                        : "bg-slate-800 text-slate-300 hover:text-white"
                    }`}
                  >
                    ⚔️ 最佳配搭裝備 ({displayedItems.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setResultTab("units")}
                    className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                      resultTab === "units"
                        ? "bg-cyan-500 text-slate-950"
                        : "bg-slate-800 text-slate-300 hover:text-white"
                    }`}
                  >
                    👥 最佳協同英雄 ({result.units?.length || 0})
                  </button>
                  <button
                    type="button"
                    onClick={() => setResultTab("traits")}
                    className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                      resultTab === "traits"
                        ? "bg-cyan-500 text-slate-950"
                        : "bg-slate-800 text-slate-300 hover:text-white"
                    }`}
                  >
                    🔗 最佳協同羈絆 ({result.traits?.length || 0})
                  </button>
                </div>

                {resultTab === "items" && (
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <label className="flex cursor-pointer items-center gap-1.5 text-slate-300">
                      <input
                        type="checkbox"
                        checked={onlyFocusUnitItems}
                        onChange={(e) =>
                          setOnlyFocusUnitItems(e.target.checked)
                        }
                        className="rounded accent-cyan-500"
                      />
                      <span>只顯示查詢英雄身上的裝備</span>
                    </label>
                    <select
                      value={itemCatFilter}
                      onChange={(e) =>
                        setItemCatFilter(
                          e.target.value as "all" | ItemCategory
                        )
                      }
                      className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-white focus:outline-none"
                    >
                      <option value="all">全部裝備類型</option>
                      <option value="craftable">⚔️ 只睇標準合成裝</option>
                      <option value="artifact">🏺 只睇奧恩神器</option>
                      <option value="radiant">🌟 只睇光明聖光裝</option>
                      <option value="emblem">👑 只睇轉職紋章</option>
                    </select>
                  </div>
                )}
              </div>

              {/* 結果表格 1：配搭裝備 */}
              {resultTab === "items" && (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[780px] text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-800 text-slate-400">
                        <th className="px-3 py-2.5">裝備英雄</th>
                        <th className="px-3 py-2.5">推薦配搭裝備</th>
                        <th className="px-3 py-2.5 text-right">
                          貝氏修正 Delta
                        </th>
                        <th className="px-3 py-2.5 text-right">
                          條件貝氏名次
                        </th>
                        <th className="px-3 py-2.5 text-right">前四率 %</th>
                        <th className="px-3 py-2.5 text-right">吃雞率 %</th>
                        <th className="px-3 py-2.5 text-right">樣本場數</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {displayedItems.map((it) => (
                        <tr
                          key={`${it.unit_id}-${it.item_id}`}
                          className="hover:bg-slate-800/40"
                        >
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-2">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={it.unit_icon}
                                alt={it.unit_name}
                                className="h-6 w-6 rounded object-cover"
                                loading="lazy"
                              />
                              <span className="font-semibold text-slate-200">
                                {it.unit_name}
                              </span>
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-2">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={it.item_icon}
                                alt={it.item_name}
                                className="h-7 w-7 rounded"
                                loading="lazy"
                              />
                              <span className="font-bold text-white">
                                {it.item_name}
                              </span>
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono font-bold">
                            <span
                              className={
                                it.adj_delta <= -0.05
                                  ? "text-emerald-400"
                                  : it.adj_delta >= 0.08
                                  ? "text-rose-400"
                                  : "text-slate-300"
                              }
                            >
                              {it.adj_delta > 0 ? "+" : ""}
                              {it.adj_delta.toFixed(2)}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono font-semibold text-emerald-300">
                            {it.adj_avg_place.toFixed(2)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-sky-300">
                            {it.top4_rate.toFixed(1)}%
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-amber-300">
                            {it.win_rate.toFixed(1)}%
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-slate-300">
                            {it.play_count.toLocaleString()} ({it.play_rate}%)
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* 結果表格 2：協同英雄 */}
              {resultTab === "units" && (
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {(result.units || []).map((u) => (
                    <div
                      key={u.unit_id}
                      className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#0b101c] p-3 text-xs"
                    >
                      <div className="flex items-center gap-2.5">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={u.unit_icon}
                          alt={u.unit_name}
                          className="h-8 w-8 rounded-lg object-cover"
                          loading="lazy"
                        />
                        <div>
                          <div className="font-bold text-white">
                            {u.unit_name}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            同場率 {u.play_rate}% ({u.play_count.toLocaleString()}{" "}
                            場)
                          </div>
                        </div>
                      </div>
                      <div className="text-right font-mono">
                        <div
                          className={`font-bold ${
                            u.adj_delta <= 0
                              ? "text-emerald-400"
                              : "text-rose-400"
                          }`}
                        >
                          Delta {u.adj_delta > 0 ? "+" : ""}
                          {u.adj_delta.toFixed(2)}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {u.avg_place.toFixed(2)} 名
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* 結果表格 3：協同羈絆 */}
              {resultTab === "traits" && (
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {(result.traits || []).map((t) => (
                    <div
                      key={t.trait_id}
                      className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#0b101c] p-3 text-xs"
                    >
                      <div>
                        <div className="font-bold text-indigo-200">
                          {t.trait_name}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          出現率 {t.play_rate}% ({t.play_count.toLocaleString()}{" "}
                          場)
                        </div>
                      </div>
                      <div className="text-right font-mono">
                        <div
                          className={`font-bold ${
                            t.adj_delta <= 0
                              ? "text-emerald-400"
                              : "text-rose-400"
                          }`}
                        >
                          Delta {t.adj_delta > 0 ? "+" : ""}
                          {t.adj_delta.toFixed(2)}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {t.avg_place.toFixed(2)} 名
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {!result && (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-dashed border-slate-800 bg-[#0d1320] py-10 text-xs text-slate-400">
          <Sparkles className="h-4 w-4 text-cyan-400" />
          <span>設定好上方英雄與已帶裝備條件後，點擊「立即查詢條件數據」即可查看第三件神裝推薦！</span>
        </div>
      )}
    </div>
  );
}
