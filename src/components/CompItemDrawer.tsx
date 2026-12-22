"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  X,
  Swords,
  Sparkles,
  Wrench,
  AlertOctagon,
  Microscope,
  ShieldAlert,
  BarChart3,
  Pin,
  ArrowRightLeft,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Cell,
} from "recharts";
import { CompositionStat, CompUnitItemStat, ItemCategory } from "@/types/meta";
import { computePivotSuggestions } from "@/lib/tftRecipes";

interface CompItemDrawerProps {
  comp: CompositionStat | null;
  allComps?: CompositionStat[];
  activeDate: string;
  onClose: () => void;
  onJumpToExplorer?: (unitId: string, unitName: string) => void;
  onSelectComp?: (comp: CompositionStat) => void;
  isPinned?: boolean;
  onTogglePin?: (compId: string) => void;
}

const CATEGORY_LABELS: Record<ItemCategory, { text: string; cls: string }> = {
  craftable: {
    text: "合成裝",
    cls: "bg-slate-800 text-slate-300 border-slate-700",
  },
  artifact: {
    text: "奧恩神器",
    cls: "bg-amber-500/20 text-amber-300 border-amber-500/40",
  },
  radiant: {
    text: "光明聖光",
    cls: "bg-yellow-400/20 text-yellow-200 border-yellow-400/40",
  },
  emblem: {
    text: "轉職紋章",
    cls: "bg-purple-500/20 text-purple-300 border-purple-500/40",
  },
  support: {
    text: "輔助裝",
    cls: "bg-teal-500/20 text-teal-300 border-teal-500/40",
  },
};

export default function CompItemDrawer({
  comp,
  allComps = [],
  activeDate,
  onClose,
  onJumpToExplorer,
  onSelectComp,
  isPinned = false,
  onTogglePin,
}: CompItemDrawerProps) {
  const [items, setItems] = useState<CompUnitItemStat[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [selectedUnitId, setSelectedUnitId] = useState<string>("");

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && comp) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [comp, onClose]);

  useEffect(() => {
    if (!comp) return;
    let cancelled = false;
    setLoading(true);

    fetch(
      `/api/comp-items?compId=${encodeURIComponent(
        comp.comp_id
      )}&date=${encodeURIComponent(activeDate)}`,
      { cache: "no-store" }
    )
      .then((r) => r.json())
      .then((json) => {
        if (cancelled) return;
        const list: CompUnitItemStat[] = json.items || [];
        setItems(list);
        if (list.length > 0) {
          setSelectedUnitId(list[0].unit_id);
        } else {
          setSelectedUnitId("");
        }
      })
      .catch(() => {
        if (!cancelled) setItems([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [comp, activeDate]);

  // 依英雄分組並將主 Carry 排在最前
  const unitTabs = useMemo(() => {
    const map = new Map<
      string,
      {
        unit_id: string;
        unit_name: string;
        unit_icon: string;
        is_carry: boolean;
        total_plays: number;
      }
    >();
    for (const it of items) {
      const prev = map.get(it.unit_id);
      if (!prev) {
        map.set(it.unit_id, {
          unit_id: it.unit_id,
          unit_name: it.unit_name,
          unit_icon: it.unit_icon,
          is_carry: it.is_carry,
          total_plays: it.play_count,
        });
      } else {
        prev.total_plays += it.play_count;
        if (it.is_carry) prev.is_carry = true;
      }
    }
    return Array.from(map.values()).sort((a, b) => {
      if (a.is_carry !== b.is_carry) return a.is_carry ? -1 : 1;
      return b.total_plays - a.total_plays;
    });
  }, [items]);

  // 當前選中英雄的裝備分類（核心三神裝 BiS、平替合成裝、必拿神器/紋章、避雷陷阱裝）
  const activeUnitAnalysis = useMemo(() => {
    const unitItems = items.filter((x) => x.unit_id === selectedUnitId);
    if (unitItems.length === 0) {
      return { bis: [], alternatives: [], specials: [], traps: [] };
    }

    // 1. 標準合成裝：先濾除明顯扣分陷阱 (adj_item_delta > 0.08)，按綜合實戰價值（出場數夠高 + 貝氏修正名次優秀）挑出前 3 件核心神裝
    const craftables = unitItems.filter((x) => x.item_category === "craftable");
    const maxPlay = Math.max(...craftables.map((c) => c.play_count), 1);

    const goodCraftables = craftables
      .filter((c) => c.adj_item_delta <= 0.07)
      .sort((a, b) => {
        // 兼顧主流出裝率與負 Delta 強度，選出最穩定的核心三神裝
        const popA = a.play_count / maxPlay;
        const popB = b.play_count / maxPlay;
        const scoreA = popA * 0.55 - a.adj_item_delta * 1.4;
        const scoreB = popB * 0.55 - b.adj_item_delta * 1.4;
        return scoreB - scoreA;
      });

    const bis = goodCraftables.slice(0, 3);
    const bisIds = new Set(bis.map((b) => b.item_id));

    const alternatives = goodCraftables
      .filter((c) => !bisIds.has(c.item_id))
      .sort((a, b) => a.adj_item_delta - b.adj_item_delta)
      .slice(0, 8);

    // 2. 高上限特殊裝備（奧恩神器 / 光明裝 / 轉職紋章 / 輔助裝，且收縮後 Delta <= -0.05）
    const specials = unitItems
      .filter(
        (x) =>
          x.item_category !== "craftable" && x.adj_item_delta <= -0.05
      )
      .sort((a, b) => a.adj_item_delta - b.adj_item_delta)
      .slice(0, 6);

    // 3. 避雷陷阱裝（名次明顯惡化 adj_item_delta > 0.07）
    const traps = unitItems
      .filter((x) => x.adj_item_delta > 0.07)
      .sort((a, b) => b.adj_item_delta - a.adj_item_delta)
      .slice(0, 5);

    return { bis, alternatives, specials, traps };
  }, [items, selectedUnitId]);

  const pivotSuggestions = useMemo(() => {
    if (!comp || allComps.length === 0) return [];
    return computePivotSuggestions(comp, allComps, 3);
  }, [comp, allComps]);

  if (!comp) return null;

  const activeUnit = unitTabs.find((u) => u.unit_id === selectedUnitId);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${comp.comp_name} 出裝速查`}
    >
      <div
        className="relative flex h-full w-full max-w-2xl flex-col border-l border-slate-700/80 bg-[#0c1220] text-slate-100 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 頂部陣容摘要與無轉職裸陣警告 */}
        <div className="border-b border-slate-800 bg-[#11192c] px-6 py-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded bg-cyan-500/20 px-2 py-0.5 text-xs font-bold text-cyan-300 ring-1 ring-cyan-500/40">
                  實戰出裝速查
                </span>
                <h2 className="text-lg font-extrabold text-white">
                  {comp.comp_name}
                </h2>
              </div>
              <p className="mt-1 text-xs text-slate-400">
                階層式貝氏平滑（以本陣容基準名次{" "}
                <span className="font-mono text-slate-200">
                  {comp.avg_place.toFixed(2)}
                </span>{" "}
                為先驗，過濾細樣本虛高裝備）
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {onTogglePin && (
                <button
                  type="button"
                  onClick={() => onTogglePin(comp.comp_id)}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                    isPinned
                      ? "border-amber-400/60 bg-amber-500/20 text-amber-300"
                      : "border-slate-700 bg-slate-800/80 text-slate-300 hover:border-amber-400/50 hover:text-amber-300"
                  }`}
                  title={isPinned ? "從本局備選列移除" : "釘選到本局備選列"}
                >
                  <Pin className="h-3.5 w-3.5" />
                  <span>{isPinned ? "已釘選" : "釘選"}</span>
                </button>
              )}
              <button
                onClick={onClose}
                className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-800 hover:text-white"
                aria-label="關閉出裝面板"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          {/* 無轉職裸陣 vs 有轉職紋章實力對比列 */}
          {comp.place_no_spat !== null && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-700/80 bg-[#090e1a] px-3.5 py-2 text-xs">
              <div className="flex flex-wrap items-center gap-4">
                <span>
                  無轉職裸陣：
                  <strong className="ml-1 font-mono text-slate-100">
                    {comp.place_no_spat.toFixed(2)} 名
                  </strong>
                  <span className="ml-1 text-slate-500">
                    ({comp.count_no_spat.toLocaleString()} 場)
                  </span>
                </span>
                {comp.place_single_spat !== null && (
                  <span>
                    有轉職紋章：
                    <strong className="ml-1 font-mono text-emerald-300">
                      {comp.place_single_spat.toFixed(2)} 名
                    </strong>
                    <span className="ml-1 text-slate-500">
                      ({comp.count_single_spat.toLocaleString()} 場)
                    </span>
                  </span>
                )}
              </div>
              {comp.spat_dependency !== null && comp.spat_dependency >= 0.45 && (
                <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-300">
                  <ShieldAlert className="h-3.5 w-3.5" />
                  高度依賴轉職（差距 {comp.spat_dependency.toFixed(2)} 名）
                </span>
              )}
            </div>
          )}
        </div>

        {/* 內容區 */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {/* 1–8 名完整分布直方圖 & 波動標準差 (Volatility) */}
          {comp.placement_dist && comp.placement_dist.length === 8 && (
            <div
              className="mb-5 rounded-xl border border-slate-800 bg-[#0f1729] p-4"
              data-testid="placement-dist-chart"
            >
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-white">
                  <BarChart3 className="h-4 w-4 text-cyan-400" />
                  <span>1–8 名完整對局分布直方圖（Volatility 分析）</span>
                </div>
                {comp.place_std_dev !== null && (
                  <span
                    className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold ${
                      comp.place_std_dev <= 2.15
                        ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                        : comp.place_std_dev >= 2.32
                        ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
                        : "border-sky-500/40 bg-sky-500/15 text-sky-300"
                    }`}
                  >
                    標準差 σ = {comp.place_std_dev.toFixed(2)} ·{" "}
                    {comp.place_std_dev <= 2.15
                      ? "🟢 低波動極穩"
                      : comp.place_std_dev >= 2.32
                      ? "🟠 高波動大起大落"
                      : "🔵 正常波動"}
                  </span>
                )}
              </div>

              {(() => {
                const total = Math.max(
                  comp.placement_dist.reduce((acc, v) => acc + v, 0),
                  1
                );
                const distData = comp.placement_dist.map((cnt, i) => ({
                  rank: `#${i + 1}`,
                  pct: Number(((cnt / total) * 100).toFixed(1)),
                  count: cnt,
                  place: i + 1,
                }));
                const barColors = [
                  "#f59e0b",
                  "#10b981",
                  "#06b6d4",
                  "#38bdf8",
                  "#64748b",
                  "#475569",
                  "#e11d48",
                  "#be123c",
                ];
                return (
                  <div className="h-[135px] w-full min-w-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={distData}
                        margin={{ top: 8, right: 8, left: -24, bottom: 0 }}
                      >
                        <XAxis
                          dataKey="rank"
                          tick={{ fill: "#94a3b8", fontSize: 11 }}
                          axisLine={{ stroke: "#334155" }}
                          tickLine={false}
                        />
                        <YAxis
                          tick={{ fill: "#64748b", fontSize: 10 }}
                          tickFormatter={(v) => `${v}%`}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          cursor={{ fill: "rgba(148, 163, 184, 0.08)" }}
                          content={({ active, payload }) => {
                            if (!active || !payload?.length) return null;
                            const d = payload[0].payload;
                            return (
                              <div className="rounded-lg border border-slate-700 bg-[#0b1120] px-2.5 py-1.5 text-xs shadow-lg">
                                <span className="font-bold text-white">
                                  第 {d.place} 名：
                                </span>
                                <span className="font-mono text-cyan-300">
                                  {d.pct}%
                                </span>{" "}
                                <span className="text-slate-400">
                                  ({d.count.toLocaleString()} 場)
                                </span>
                              </div>
                            );
                          }}
                        />
                        <Bar dataKey="pct" radius={[4, 4, 0, 0]} maxBarSize={36}>
                          {distData.map((entry, idx) => (
                            <Cell key={entry.rank} fill={barColors[idx]} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                );
              })()}
            </div>
          )}

          {loading ? (
            <div className="py-16 text-center text-sm text-slate-400">
              正在讀取英雄出裝統計...
            </div>
          ) : unitTabs.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-800 py-14 text-center text-sm text-slate-400">
              此陣容目前無詳細英雄出裝記錄（如處於範例模式，請切回真實 SQLite 數據庫查看）。
            </div>
          ) : (
            <div className="space-y-5">
              {/* 英雄切換標籤列 */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-400">
                    選擇陣容內英雄查看出裝：
                  </span>
                  {activeUnit && onJumpToExplorer && (
                    <button
                      type="button"
                      onClick={() =>
                        onJumpToExplorer(
                          activeUnit.unit_id,
                          activeUnit.unit_name
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1 text-xs font-semibold text-cyan-300 transition hover:bg-cyan-500/20"
                    >
                      <Microscope className="h-3.5 w-3.5" />
                      <span>
                        送入 Explorer 查「{activeUnit.unit_name}」多件裝組合
                      </span>
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  {unitTabs.slice(0, 8).map((u) => {
                    const active = u.unit_id === selectedUnitId;
                    return (
                      <button
                        key={u.unit_id}
                        type="button"
                        onClick={() => setSelectedUnitId(u.unit_id)}
                        className={`flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                          active
                            ? "border-cyan-400 bg-cyan-500/20 text-white shadow-sm shadow-cyan-500/20"
                            : "border-slate-800 bg-slate-900/80 text-slate-300 hover:border-slate-700"
                        }`}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={u.unit_icon}
                          alt={u.unit_name}
                          className="h-6 w-6 rounded-md object-cover ring-1 ring-slate-700"
                          loading="lazy"
                        />
                        <span>{u.unit_name}</span>
                        {u.is_carry && (
                          <span className="rounded bg-amber-500/25 px-1 py-0.2 text-[10px] text-amber-300">
                            主C
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 區塊 1：推薦核心三神裝 (BiS) */}
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/15 p-4">
                <div className="mb-3 flex items-center gap-2 text-sm font-bold text-emerald-300">
                  <Swords className="h-4 w-4" />
                  <span>推薦核心合成三神裝（BiS 標準成裝）</span>
                </div>
                {activeUnitAnalysis.bis.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    此英雄暫無足夠標準合成裝樣本。
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    {activeUnitAnalysis.bis.map((it) => (
                      <div
                        key={it.item_id}
                        className="flex items-center gap-2.5 rounded-lg border border-emerald-500/25 bg-[#0c1424] p-2.5"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={it.item_icon}
                          alt={it.item_name}
                          className="h-8 w-8 shrink-0 rounded-md ring-1 ring-emerald-400/40"
                          loading="lazy"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-bold text-white">
                            {it.item_name}
                          </div>
                          <div className="mt-0.5 flex items-center gap-2 font-mono text-[11px]">
                            <span className="text-emerald-300">
                              {it.adj_avg_place.toFixed(2)}名
                            </span>
                            <span
                              className={
                                it.adj_item_delta <= 0
                                  ? "text-cyan-300"
                                  : "text-slate-400"
                              }
                            >
                              ({it.adj_item_delta > 0 ? "+" : ""}
                              {it.adj_item_delta.toFixed(2)})
                            </span>
                          </div>
                          {it.play_count > 0 && (
                            <div className="text-[10px] text-slate-500">
                              {it.play_count.toLocaleString()} 場
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* 區塊 2：高上限奧恩神器 / 光明裝 / 轉職紋章 */}
              {activeUnitAnalysis.specials.length > 0 && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-950/15 p-4">
                  <div className="mb-3 flex items-center gap-2 text-sm font-bold text-amber-300">
                    <Sparkles className="h-4 w-4" />
                    <span>見到必拿！高收益神器 / 光明裝 / 轉職</span>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {activeUnitAnalysis.specials.map((it) => {
                      const catBadge = CATEGORY_LABELS[it.item_category];
                      return (
                        <div
                          key={it.item_id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#0c1424] px-3 py-2"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={it.item_icon}
                              alt={it.item_name}
                              className="h-7 w-7 shrink-0 rounded"
                              loading="lazy"
                            />
                            <div className="min-w-0">
                              <div className="truncate text-xs font-semibold text-white">
                                {it.item_name}
                              </div>
                              <span
                                className={`inline-block rounded border px-1 py-0.2 text-[10px] ${catBadge.cls}`}
                              >
                                {catBadge.text}
                              </span>
                            </div>
                          </div>
                          <div className="shrink-0 text-right font-mono text-xs">
                            <div className="font-bold text-emerald-300">
                              Delta {it.adj_item_delta.toFixed(2)}
                            </div>
                            <div className="text-[10px] text-slate-400">
                              預估 {it.adj_avg_place.toFixed(2)} 名
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 區塊 3：消化散件平替成裝 */}
              {activeUnitAnalysis.alternatives.length > 0 && (
                <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
                  <div className="mb-3 flex items-center gap-2 text-sm font-bold text-sky-300">
                    <Wrench className="h-4 w-4" />
                    <span>消化散件可用平替裝（唔使硬等完美神裝掉血）</span>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {activeUnitAnalysis.alternatives.map((it) => (
                      <div
                        key={it.item_id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-800/90 bg-[#0b111e] px-3 py-2"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={it.item_icon}
                            alt={it.item_name}
                            className="h-7 w-7 shrink-0 rounded"
                            loading="lazy"
                          />
                          <div className="min-w-0">
                            <div className="truncate text-xs font-medium text-slate-100">
                              {it.item_name}
                            </div>
                            {it.play_count > 0 && (
                              <div className="text-[10px] text-slate-500">
                                {it.play_count.toLocaleString()} 場
                              </div>
                            )}
                          </div>
                        </div>
                        <div className="shrink-0 text-right font-mono text-xs">
                          <span
                            className={
                              it.adj_item_delta <= 0
                                ? "font-semibold text-emerald-300"
                                : "text-slate-300"
                            }
                          >
                            {it.adj_item_delta > 0 ? "+" : ""}
                            {it.adj_item_delta.toFixed(2)}
                          </span>
                          <div className="text-[10px] text-slate-500">
                            {it.adj_avg_place.toFixed(2)} 名
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 區塊 4：避雷陷阱裝 */}
              {activeUnitAnalysis.traps.length > 0 && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-950/15 p-4">
                  <div className="mb-2.5 flex items-center gap-2 text-sm font-bold text-rose-300">
                    <AlertOctagon className="h-4 w-4" />
                    <span>避雷警告：此英雄帶咗名次反而退步嘅陷阱裝</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {activeUnitAnalysis.traps.map((it) => (
                      <div
                        key={it.item_id}
                        className="flex items-center gap-2 rounded-lg border border-rose-500/25 bg-[#0c1220] px-2.5 py-1.5 text-xs"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={it.item_icon}
                          alt={it.item_name}
                          className="h-6 w-6 rounded opacity-85"
                          loading="lazy"
                        />
                        <span className="text-slate-200">{it.item_name}</span>
                        <span className="font-mono font-bold text-rose-400">
                          +{it.adj_item_delta.toFixed(2)} 名
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {/* 區塊 5：被搶牌時的轉陣搖擺推薦 (Pivot Suggestions) */}
              {pivotSuggestions.length > 0 && (
                <div className="rounded-xl border border-indigo-500/30 bg-indigo-950/15 p-4">
                  <div className="mb-1 flex items-center gap-2 text-sm font-bold text-indigo-300">
                    <ArrowRightLeft className="h-4 w-4" />
                    <span>同行太多怎麼辦？無痛轉陣搖擺推薦（Pivot Suggestions）</span>
                  </div>
                  <p className="mb-3 text-[11px] text-slate-400">
                    依據「主 C 核心裝備重疊度 50% ＋ 核心英雄 35% ＋ 羈絆 15%」計算，被搶牌時可直接切換檢查出裝：
                  </p>
                  <div className="space-y-2">
                    {pivotSuggestions.map((piv) => {
                      const mainCarry =
                        piv.comp.champion_previews?.find(
                          (u) => u.is_carry && u.unit_icon
                        ) || piv.comp.champion_previews?.find((u) => u.unit_icon);
                      const placeDiff = piv.comp.adj_avg_place - comp.adj_avg_place;
                      return (
                        <button
                          key={piv.comp.comp_id}
                          type="button"
                          onClick={() => onSelectComp?.(piv.comp)}
                          className="flex w-full items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#0b111e] p-2.5 text-left text-xs transition hover:border-indigo-400/60 hover:bg-[#10182b]"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            {mainCarry?.unit_icon && (
                              /* eslint-disable-next-line @next/next/no-img-element */
                              <img
                                src={mainCarry.unit_icon}
                                alt={mainCarry.unit_name}
                                className="h-9 w-9 shrink-0 rounded-lg object-cover ring-1 ring-indigo-400/50"
                              />
                            )}
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="truncate font-bold text-white">
                                  {piv.comp.comp_name}
                                </span>
                                <span className="rounded bg-indigo-500/20 px-1.5 py-0.2 font-mono text-[10px] font-bold text-indigo-200">
                                  契合 {piv.similarityScore}%
                                </span>
                              </div>
                              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-400">
                                {piv.sharedItems.length > 0 && (
                                  <span className="inline-flex items-center gap-1">
                                    <span>共用裝:</span>
                                    {piv.sharedItems.slice(0, 4).map((si) => (
                                      /* eslint-disable-next-line @next/next/no-img-element */
                                      <img
                                        key={si.itemId}
                                        src={si.itemIcon}
                                        alt={si.itemName}
                                        title={si.itemName}
                                        className="h-4 w-4 rounded-sm"
                                      />
                                    ))}
                                  </span>
                                )}
                                {piv.sharedUnits.length > 0 && (
                                  <span className="truncate">
                                    ｜同棋: {piv.sharedUnits.slice(0, 3).join("、")}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                          <div className="shrink-0 text-right font-mono">
                            <div className="font-bold text-emerald-300">
                              {piv.comp.adj_avg_place.toFixed(2)} 名
                            </div>
                            <div
                              className={`text-[10px] ${
                                placeDiff <= -0.02
                                  ? "text-emerald-400"
                                  : placeDiff >= 0.05
                                  ? "text-amber-300"
                                  : "text-slate-400"
                              }`}
                            >
                              {placeDiff > 0 ? "+" : ""}
                              {placeDiff.toFixed(2)}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
