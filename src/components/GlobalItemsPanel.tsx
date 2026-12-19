"use client";

import React, { useMemo, useState } from "react";
import { Search, X, Sparkles, Microscope } from "lucide-react";
import { GlobalItemStat, ItemCategory } from "@/types/meta";

interface GlobalItemsPanelProps {
  items: GlobalItemStat[];
  onInspectUnitItemInExplorer?: (unitId: string, itemId: string) => void;
}

const CATEGORY_TABS: Array<{
  key: "all" | ItemCategory;
  label: string;
  desc: string;
}> = [
  { key: "all", label: "全部裝備", desc: "全服所有裝備總覽" },
  { key: "artifact", label: "🏺 奧恩神器", desc: "開神器鐵砧 4 選 1 急救" },
  { key: "craftable", label: "⚔️ 標準合成裝", desc: "日常散件合成強度與適配主C" },
  { key: "emblem", label: "👑 轉職紋章", desc: "開局轉職紋章強弱排行" },
  { key: "radiant", label: "🌟 光明聖光裝", desc: "光明武器庫最優選擇" },
  { key: "support", label: "🛡️ 輔助裝", desc: "團隊輔助裝備收益排行" },
];

const CAT_BADGE: Record<ItemCategory, string> = {
  craftable: "bg-slate-800 text-slate-300 border-slate-700",
  artifact: "bg-amber-500/20 text-amber-300 border-amber-500/40",
  radiant: "bg-yellow-400/20 text-yellow-200 border-yellow-400/40",
  emblem: "bg-purple-500/20 text-purple-300 border-purple-500/40",
  support: "bg-teal-500/20 text-teal-300 border-teal-500/40",
};

const CAT_NAME: Record<ItemCategory, string> = {
  craftable: "標準合成",
  artifact: "奧恩神器",
  radiant: "光明聖光",
  emblem: "轉職紋章",
  support: "輔助裝備",
};

function getItemTier(score: number): { tier: string; cls: string } {
  if (score >= 78)
    return {
      tier: "S",
      cls: "bg-gradient-to-br from-cyan-400 to-emerald-400 text-slate-950",
    };
  if (score >= 60)
    return {
      tier: "A",
      cls: "bg-sky-500/25 text-sky-200 ring-1 ring-sky-400/50",
    };
  if (score >= 40)
    return {
      tier: "B",
      cls: "bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/40",
    };
  return {
    tier: "C",
    cls: "bg-slate-700/60 text-slate-300 ring-1 ring-slate-600",
  };
}

export default function GlobalItemsPanel({
  items,
  onInspectUnitItemInExplorer,
}: GlobalItemsPanelProps) {
  const [category, setCategory] = useState<"all" | ItemCategory>("artifact");
  const [query, setQuery] = useState<string>("");
  const [minGames, setMinGames] = useState<number>(200);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items
      .filter((it) => {
        if (category !== "all" && it.item_category !== category) return false;
        if (it.play_count < minGames) return false;
        if (!q) return true;
        return it.search_text.toLowerCase().includes(q);
      })
      .sort((a, b) => {
        if (category !== "all") {
          return b.score_item - a.score_item;
        }
        return a.adj_avg_place - b.adj_avg_place;
      });
  }, [items, category, query, minGames]);

  return (
    <div className="space-y-5">
      {/* 篩選控制區 */}
      <section className="rounded-2xl border border-slate-800 bg-[#101726] p-5 shadow-lg">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-white">
              <Sparkles className="h-4 w-4 text-amber-400" />
              <span>實戰裝備 / 奧恩神器 / 轉職紋章反查器</span>
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              採用「分層 Min-Max 標準化（同類裝備內部 0–100 評分）」＋ 貝氏平滑修正（m = 300），開鐵砧 3 秒揀出最強裝備與適配主 C！
            </p>
          </div>

          {/* 搜尋框 + 最低場數 */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative w-64 sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
              <input
                type="text"
                data-testid="global-item-search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜裝備或適配英雄（如：枯萎、賈克斯）..."
                className="w-full rounded-xl border border-slate-700 bg-[#0b101c] py-2 pl-9 pr-8 text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="absolute right-2.5 top-2.5 text-slate-400 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-[#0b101c] px-3 py-1.5 text-xs">
              <span className="text-slate-400">最低場數：</span>
              <select
                value={minGames}
                onChange={(e) => setMinGames(Number(e.target.value))}
                className="bg-transparent font-mono font-semibold text-cyan-300 focus:outline-none"
              >
                <option value={0} className="bg-slate-900">
                  0+ 場
                </option>
                <option value={200} className="bg-slate-900">
                  200+ 場
                </option>
                <option value={1000} className="bg-slate-900">
                  1,000+ 場
                </option>
                <option value={5000} className="bg-slate-900">
                  5,000+ 場
                </option>
              </select>
            </div>
          </div>
        </div>

        {/* 裝備類別快速切換 Tabs */}
        <div className="mt-4 flex flex-wrap gap-2">
          {CATEGORY_TABS.map((tab) => {
            const active = category === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setCategory(tab.key)}
                data-testid={`item-cat-${tab.key}`}
                className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                  active
                    ? "bg-cyan-500 text-slate-950 shadow-sm shadow-cyan-500/30"
                    : "border border-slate-700/80 bg-slate-800/70 text-slate-300 hover:border-slate-600 hover:text-white"
                }`}
                title={tab.desc}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* 裝備排行榜表格 */}
      <section className="overflow-hidden rounded-2xl border border-slate-800 bg-[#101726] shadow-lg">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[920px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-800 bg-[#0c1220] text-xs font-semibold uppercase tracking-wider text-slate-400">
                <th className="px-4 py-3 text-center">同類評級</th>
                <th className="px-4 py-3">裝備名稱 / 類別</th>
                <th className="px-4 py-3">同類強度分</th>
                <th className="px-4 py-3 text-right">貝氏修正名次</th>
                <th className="px-4 py-3 text-right">前四率 %</th>
                <th className="px-4 py-3 text-right">吃雞率 %</th>
                <th className="px-4 py-3 text-right">場數</th>
                <th className="px-4 py-3">
                  最佳適配英雄（點擊英雄可送入 Explorer 查配裝）
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {filteredItems.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-6 py-12 text-center text-sm text-slate-400"
                  >
                    無符合條件的裝備，請切換分類或降低場數門檻。
                  </td>
                </tr>
              ) : (
                filteredItems.map((it, idx) => {
                  const tBadge = getItemTier(it.score_item);
                  return (
                    <tr
                      key={it.item_id}
                      data-testid="global-item-row"
                      className="transition hover:bg-slate-800/40"
                    >
                      <td className="px-4 py-3 text-center">
                        <div className="flex items-center justify-center gap-2">
                          <span className="w-6 font-mono text-xs text-slate-400">
                            #{idx + 1}
                          </span>
                          <span
                            className={`inline-flex h-6 w-6 items-center justify-center rounded-md text-xs font-extrabold ${tBadge.cls}`}
                          >
                            {tBadge.tier}
                          </span>
                        </div>
                      </td>

                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={it.item_icon}
                            alt={it.item_name}
                            className="h-8 w-8 rounded-md ring-1 ring-slate-700"
                            loading="lazy"
                          />
                          <div>
                            <div className="font-bold text-white">
                              {it.item_name}
                            </div>
                            <span
                              className={`inline-block rounded border px-1.5 py-0.2 text-[10px] ${
                                CAT_BADGE[it.item_category]
                              }`}
                            >
                              {CAT_NAME[it.item_category]}
                            </span>
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3">
                        <div className="w-24">
                          <span className="font-mono text-xs font-bold text-cyan-300">
                            {it.score_item.toFixed(1)}
                          </span>
                          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-emerald-400"
                              style={{
                                width: `${Math.min(
                                  100,
                                  Math.max(5, it.score_item)
                                )}%`,
                              }}
                            />
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3 text-right font-mono text-sm font-bold text-emerald-300">
                        {it.adj_avg_place.toFixed(2)}
                      </td>

                      <td className="px-4 py-3 text-right font-mono text-sm text-sky-300">
                        {it.top4_rate.toFixed(1)}%
                      </td>

                      <td className="px-4 py-3 text-right font-mono text-sm text-amber-300">
                        {it.win_rate.toFixed(1)}%
                      </td>

                      <td className="px-4 py-3 text-right font-mono text-xs text-slate-300">
                        {it.play_count.toLocaleString()}
                      </td>

                      <td className="px-4 py-3">
                        {it.top_users.length === 0 ? (
                          <span className="text-xs text-slate-500">
                            全陣容通用
                          </span>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {it.top_users.slice(0, 4).map((u) => (
                              <button
                                key={u.unit_id}
                                type="button"
                                onClick={() =>
                                  onInspectUnitItemInExplorer?.(
                                    u.unit_id,
                                    it.item_id
                                  )
                                }
                                className="group flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-[#0b111e] px-2 py-1 text-xs transition hover:border-cyan-500/60 hover:bg-cyan-950/30"
                                title={`點擊在 Explorer 查看「${u.unit_name} + ${it.item_name}」的最佳副裝配搭`}
                              >
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={u.unit_icon}
                                  alt={u.unit_name}
                                  className="h-5 w-5 rounded object-cover"
                                  loading="lazy"
                                />
                                <span className="font-medium text-slate-200 group-hover:text-white">
                                  {u.unit_name}
                                </span>
                                <span
                                  className={`font-mono text-[11px] font-semibold ${
                                    u.delta <= 0
                                      ? "text-emerald-400"
                                      : "text-rose-400"
                                  }`}
                                >
                                  {u.delta > 0 ? "+" : ""}
                                  {u.delta.toFixed(2)}
                                </span>
                                <Microscope className="h-3 w-3 text-slate-500 group-hover:text-cyan-400" />
                              </button>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
