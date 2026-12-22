"use client";

import React, { useMemo, useState } from "react";
import {
  Anvil,
  Check,
  Copy,
  Minus,
  Pin,
  Plus,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import { CompositionStat } from "@/types/meta";
import {
  BASIC_COMPONENTS,
  COMPONENT_BY_ID,
  CRAFTABLE_RECIPES,
  RECIPE_BY_ID,
  ComponentId,
  CraftableRecipe,
  canCraftWithBag,
  extractCompCraftableSlots,
  solveBestCraftableMatch,
  subtractRecipeFromBag,
} from "@/lib/tftRecipes";

interface SlamAdvisorPanelProps {
  compositions: CompositionStat[];
  pinnedCompIds: string[];
  onTogglePinComp: (compId: string) => void;
  onSelectComp: (comp: CompositionStat) => void;
}

export default function SlamAdvisorPanel({
  compositions,
  pinnedCompIds,
  onTogglePinComp,
  onSelectComp,
}: SlamAdvisorPanelProps) {
  const [bag, setBag] = useState<Partial<Record<ComponentId, number>>>({});
  const [slammedItems, setSlammedItems] = useState<string[]>([]);
  const [onlyNoSpat, setOnlyNoSpat] = useState<boolean>(true);
  const [minGames, setMinGames] = useState<number>(150);
  const [showSlammedPicker, setShowSlammedPicker] = useState<boolean>(false);
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null);

  const totalComponents = useMemo(
    () => Object.values(bag).reduce((s, n) => s + (n || 0), 0),
    [bag]
  );

  const hasInput = totalComponents > 0 || slammedItems.length > 0;

  const adjustComponent = (id: ComponentId, delta: number) => {
    setBag((prev) => {
      const nextVal = Math.max(0, Math.min(8, (prev[id] || 0) + delta));
      const next = { ...prev };
      if (nextVal > 0) next[id] = nextVal;
      else delete next[id];
      return next;
    });
  };

  const addSlammedItem = (itemId: string) => {
    setSlammedItems((prev) => [...prev, itemId]);
  };

  const removeSlammedAt = (idx: number) => {
    setSlammedItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const forgeItemFromBag = (recipe: CraftableRecipe) => {
    if (!canCraftWithBag(recipe, bag)) return;
    setBag((prev) => subtractRecipeFromBag(prev, recipe));
    setSlammedItems((prev) => [...prev, recipe.itemId]);
  };

  const resetAll = () => {
    setBag({});
    setSlammedItems([]);
  };

  const handleCopyCode = async (
    e: React.MouseEvent,
    compId: string,
    code: string
  ) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCodeId(compId);
      window.setTimeout(() => {
        setCopiedCodeId((prev) => (prev === compId ? null : prev));
      }, 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  // 可選陣容池（過濾場數與選擇性過濾高轉職依賴陣）
  const eligibleComps = useMemo(() => {
    return compositions
      .filter((c) => {
        if (c.play_count < minGames) return false;
        if (onlyNoSpat && c.spat_dependency !== null && c.spat_dependency >= 0.45) {
          return false;
        }
        return true;
      })
      .map((comp) => ({
        comp,
        effPlace: onlyNoSpat ? comp.adj_place_no_spat : comp.adj_avg_place,
        slots: extractCompCraftableSlots(comp),
      }))
      .sort((a, b) => a.effPlace - b.effPlace);
  }, [compositions, minGames, onlyNoSpat]);

  // 1. 現在就能直接合出的「最通用過渡裝 (Best Flex Slams)」
  const flexSlams = useMemo(() => {
    if (totalComponents < 2) return [];
    const craftableNow = CRAFTABLE_RECIPES.filter((r) => canCraftWithBag(r, bag));
    const totalPool = Math.max(1, eligibleComps.length);

    return craftableNow
      .map((recipe) => {
        let carryHits = 0;
        let otherHits = 0;
        let weightedScore = 0;
        const topTargets: Array<{
          compName: string;
          unitIcon: string;
          isCarry: boolean;
          effPlace: number;
        }> = [];

        for (const entry of eligibleComps) {
          const matchedSlots = entry.slots.filter((s) => s.itemId === recipe.itemId);
          if (matchedSlots.length === 0) continue;
          const bestSlot = matchedSlots.sort((a, b) => b.weight - a.weight)[0];
          const unitPreview = entry.comp.champion_previews?.find(
            (u) => u.unit_name === bestSlot.unitName
          );
          const strengthMul = Math.max(0.5, 1.35 - (entry.effPlace - 3.9) * 0.65);

          if (bestSlot.isCarry) {
            carryHits += 1;
            weightedScore += 1.8 * strengthMul;
          } else {
            otherHits += 1;
            weightedScore += 1.0 * strengthMul;
          }

          topTargets.push({
            compName: entry.comp.comp_name,
            unitIcon: unitPreview?.unit_icon || "",
            isCarry: bestSlot.isCarry,
            effPlace: entry.effPlace,
          });
        }

        topTargets.sort((a, b) => {
          if (a.isCarry !== b.isCarry) return a.isCarry ? -1 : 1;
          return a.effPlace - b.effPlace;
        });

        return {
          recipe,
          carryHits,
          otherHits,
          totalHits: carryHits + otherHits,
          coveragePct: Math.round(((carryHits + otherHits) / totalPool) * 100),
          weightedScore,
          topTargets: topTargets.slice(0, 4),
        };
      })
      .sort((a, b) => b.weightedScore - a.weightedScore)
      .slice(0, 8);
  }, [bag, totalComponents, eligibleComps]);

  // 2. 根據「已合裝備 + 散件不重複最大配對」推薦最適合的陣容
  const matchedComps = useMemo(() => {
    if (!hasInput) return [];

    return eligibleComps
      .map(({ comp, effPlace, slots }) => {
        // 先消耗「已合出裝備」對應的槽位（優先消耗主 C 槽位）
        const availableSlammed = [...slammedItems];
        const usedSlotIndices = new Set<number>();
        const slammedHits: typeof slots = [];

        const orderedIndices = slots
          .map((_, idx) => idx)
          .sort((a, b) => slots[b].weight - slots[a].weight);

        for (const idx of orderedIndices) {
          const slot = slots[idx];
          const sPos = availableSlammed.indexOf(slot.itemId);
          if (sPos >= 0) {
            availableSlammed.splice(sPos, 1);
            usedSlotIndices.add(idx);
            slammedHits.push(slot);
          }
        }

        const remainingSlots = slots.filter((_, idx) => !usedSlotIndices.has(idx));
        const { crafted: craftableHits, remainingBag } = solveBestCraftableMatch(
          bag,
          remainingSlots
        );

        const allHitSet = new Set([...slammedHits, ...craftableHits]);
        const unfulfilledCarrySlots = remainingSlots
          .filter((s) => s.isCarry && !allHitSet.has(s))
          .slice(0, 3);

        // 計算還差哪些散件（給選秀優先級參考）
        const missingNeeds: Partial<Record<ComponentId, number>> = {};
        const poolLeft: Partial<Record<ComponentId, number>> = { ...remainingBag };
        for (const s of unfulfilledCarrySlots) {
          const r = RECIPE_BY_ID[s.itemId];
          if (!r) continue;
          for (const c of r.components) {
            if ((poolLeft[c] || 0) > 0) {
              poolLeft[c] = (poolLeft[c] || 0) - 1;
            } else {
              missingNeeds[c] = (missingNeeds[c] || 0) + 1;
            }
          }
        }
        const missingComponents: ComponentId[] = [];
        Object.entries(missingNeeds).forEach(([cid, cnt]) => {
          for (let i = 0; i < (cnt || 0); i++) {
            missingComponents.push(cid as ComponentId);
          }
        });

        const totalHitWeight =
          slammedHits.reduce((s, x) => s + x.weight * 1.15, 0) +
          craftableHits.reduce((s, x) => s + x.weight, 0);
        const totalPossibleCarryWeight = Math.max(
          2.0,
          slots.filter((s) => s.isCarry).reduce((s, x) => s + x.weight, 0)
        );
        const carryHitCount =
          slammedHits.filter((s) => s.isCarry).length +
          craftableHits.filter((s) => s.isCarry).length;

        const matchScore =
          totalHitWeight * 10 +
          carryHitCount * 4 -
          Math.max(0, effPlace - 4.0) * 14 -
          availableSlammed.length * 6; // 已合裝但完全塞不進這套陣的扣分

        const leftoverBagCount = Object.values(remainingBag).reduce(
          (s, n) => s + (n || 0),
          0
        );

        return {
          comp,
          effPlace,
          slammedHits,
          craftableHits,
          unusedSlammed: availableSlammed,
          missingComponents: missingComponents.slice(0, 4),
          leftoverBagCount,
          carryCoveragePct: Math.min(
            100,
            Math.round(
              ((slammedHits
                .filter((x) => x.isCarry)
                .reduce((s, x) => s + x.weight, 0) +
                craftableHits
                  .filter((x) => x.isCarry)
                  .reduce((s, x) => s + x.weight, 0)) /
                totalPossibleCarryWeight) *
                100
            )
          ),
          matchScore,
        };
      })
      .filter((r) => r.slammedHits.length > 0 || r.craftableHits.length > 0)
      .sort((a, b) => b.matchScore - a.matchScore)
      .slice(0, 12);
  }, [hasInput, eligibleComps, bag, slammedItems]);

  return (
    <div className="space-y-5">
      {/* ==================== 區段 1：裝備散件輸入區 ==================== */}
      <section className="rounded-2xl border border-slate-800 bg-[#101726] p-5 shadow-lg">
        <div className="mb-4 flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-white">
              <Anvil className="h-4 w-4 text-orange-400" />
              <span>散件 → 選陣與通用合裝決策器（Slam & Flex Helper）</span>
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              點選你目前手上的散件（可重複點選）或已合出的成裝，自動精算「<span className="text-amber-300">現在先合哪件最百搭</span>」以及「<span className="text-emerald-300">不重複耗散件前提下最契合的強勢陣容</span>」。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0b101c] px-2.5 py-1.5 text-slate-200">
              <input
                type="checkbox"
                checked={onlyNoSpat}
                onChange={(e) => setOnlyNoSpat(e.target.checked)}
                className="rounded accent-cyan-500"
              />
              <span>排除高轉職依賴陣</span>
            </label>
            <select
              value={minGames}
              onChange={(e) => setMinGames(Number(e.target.value))}
              className="rounded-lg border border-slate-700 bg-[#0b101c] px-2.5 py-1.5 text-white focus:border-cyan-500 focus:outline-none"
            >
              <option value={100}>最低 100 場</option>
              <option value={150}>最低 150 場</option>
              <option value={300}>最低 300 場</option>
              <option value={500}>最低 500 場</option>
            </select>
            {hasInput && (
              <button
                type="button"
                onClick={resetAll}
                className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-slate-300 transition hover:border-rose-500/50 hover:text-rose-300"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>清空</span>
              </button>
            )}
          </div>
        </div>

        {/* 8 大基礎散件點擊格 */}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-8">
          {BASIC_COMPONENTS.map((comp) => {
            const count = bag[comp.id] || 0;
            return (
              <div
                key={comp.id}
                className={`group relative flex flex-col items-center rounded-xl border p-2.5 transition ${
                  count > 0
                    ? `${comp.colorCls} ring-1 ring-white/25`
                    : "border-slate-800 bg-[#0b101c] text-slate-300 hover:border-slate-600"
                }`}
              >
                <button
                  type="button"
                  onClick={() => adjustComponent(comp.id, 1)}
                  data-testid={`component-btn-${comp.id}`}
                  className="flex w-full flex-col items-center gap-1.5"
                  title={`點擊 +1 ${comp.name}`}
                >
                  <div className="relative">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={comp.icon}
                      alt={comp.name}
                      className="h-10 w-10 rounded-lg object-cover ring-1 ring-slate-700/80"
                    />
                    {count > 0 && (
                      <span className="absolute -right-2 -top-2 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-cyan-400 px-1 font-mono text-[11px] font-extrabold text-slate-950 shadow">
                        {count}
                      </span>
                    )}
                  </div>
                  <span className="text-xs font-bold">{comp.shortName}</span>
                </button>

                {count > 0 && (
                  <div className="mt-1.5 flex w-full items-center justify-center gap-1">
                    <button
                      type="button"
                      onClick={() => adjustComponent(comp.id, -1)}
                      className="flex h-5 w-6 items-center justify-center rounded bg-slate-900/80 text-slate-300 hover:bg-rose-950 hover:text-rose-300"
                      title="減少 1 個"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => adjustComponent(comp.id, 1)}
                      className="flex h-5 w-6 items-center justify-center rounded bg-slate-900/80 text-slate-300 hover:bg-emerald-950 hover:text-emerald-300"
                      title="增加 1 個"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* 已合出成裝列 + 展開 36 件成裝選擇器 */}
        <div className="mt-4 border-t border-slate-800/80 pt-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-slate-400">已合出的成裝：</span>
            {slammedItems.length === 0 ? (
              <span className="text-slate-500">尚未標記</span>
            ) : (
              slammedItems.map((iid, idx) => {
                const r = RECIPE_BY_ID[iid];
                if (!r) return null;
                return (
                  <span
                    key={`${iid}-${idx}`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-950/25 px-2 py-1 text-emerald-100"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={r.icon} alt={r.name} className="h-5 w-5 rounded" />
                    <span className="font-semibold">{r.name}</span>
                    <button
                      type="button"
                      onClick={() => removeSlammedAt(idx)}
                      className="text-slate-400 hover:text-rose-300"
                      title="移除此成裝"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                );
              })
            )}

            <button
              type="button"
              onClick={() => setShowSlammedPicker((v) => !v)}
              className="ml-auto inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/70 px-2.5 py-1 text-[11px] font-semibold text-cyan-300 transition hover:border-cyan-500/50"
            >
              <Plus className="h-3 w-3" />
              <span>{showSlammedPicker ? "收合 36 件成裝清單" : "手動加入已合成裝"}</span>
            </button>
          </div>

          {showSlammedPicker && (
            <div className="mt-3 grid grid-cols-3 gap-1.5 rounded-xl border border-slate-800 bg-[#0b101c] p-3 sm:grid-cols-6 lg:grid-cols-9">
              {CRAFTABLE_RECIPES.map((r) => (
                <button
                  key={r.itemId}
                  type="button"
                  onClick={() => addSlammedItem(r.itemId)}
                  className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900/80 px-2 py-1.5 text-left text-[11px] text-slate-200 transition hover:border-cyan-500/50 hover:bg-slate-800"
                  title={`加入 ${r.name}（${COMPONENT_BY_ID[r.components[0]].shortName} + ${COMPONENT_BY_ID[r.components[1]].shortName}）`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={r.icon} alt={r.name} className="h-5 w-5 shrink-0 rounded" />
                  <span className="truncate">{r.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {!hasInput ? (
        <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-slate-800 bg-[#0d1320] py-12 text-center text-xs text-slate-400">
          <Sparkles className="h-5 w-5 text-amber-400" />
          <div className="font-semibold text-slate-200">
            先點選上方 2 個以上散件，或加入你已經合出的裝備
          </div>
          <div className="text-slate-500">
            範例：開局拿到「攻速 + 魔棒 + 大劍」，立即看出先合羊刀還是巨人殺手更百搭！
          </div>
        </div>
      ) : (
        <>
          {/* ==================== 區段 2：現在可以先合的通用過渡裝 (Best Flex Slams) ==================== */}
          {flexSlams.length > 0 && (
            <section className="rounded-2xl border border-slate-800 bg-[#101726] p-5 shadow-lg">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-white">
                  ⚡ 現在就能合出的「通用過渡裝」排行（Best Flex Slams）
                </h3>
                <span className="text-[11px] text-slate-400">
                  點擊右側「標記已合」會自動扣除 2 個散件並鎖定進已合成裝
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-4">
                {flexSlams.map((slam, idx) => {
                  const [c1, c2] = slam.recipe.components;
                  return (
                    <div
                      key={slam.recipe.itemId}
                      className={`flex flex-col justify-between gap-2.5 rounded-xl border p-3 text-xs ${
                        idx === 0
                          ? "border-amber-400/45 bg-amber-950/15"
                          : "border-slate-800 bg-[#0b101c]"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={slam.recipe.icon}
                            alt={slam.recipe.name}
                            className="h-9 w-9 shrink-0 rounded-lg ring-1 ring-slate-700"
                          />
                          <div className="min-w-0">
                            <div className="truncate font-bold text-white">
                              {idx === 0 ? "★ " : ""}
                              {slam.recipe.name}
                            </div>
                            <div className="mt-0.5 flex items-center gap-1 text-[10px] text-slate-400">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={COMPONENT_BY_ID[c1].icon}
                                alt={COMPONENT_BY_ID[c1].shortName}
                                className="h-3.5 w-3.5 rounded-sm"
                              />
                              <span>+</span>
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={COMPONENT_BY_ID[c2].icon}
                                alt={COMPONENT_BY_ID[c2].shortName}
                                className="h-3.5 w-3.5 rounded-sm"
                              />
                            </div>
                          </div>
                        </div>
                        <span className="shrink-0 rounded bg-cyan-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-cyan-300">
                          {slam.coveragePct}% 陣容
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 border-t border-slate-800/80 pt-2">
                        <div className="flex items-center gap-1">
                          {slam.topTargets.map((t, ti) =>
                            t.unitIcon ? (
                              /* eslint-disable-next-line @next/next/no-img-element */
                              <img
                                key={`${slam.recipe.itemId}-t-${ti}`}
                                src={t.unitIcon}
                                alt={t.compName}
                                title={`${t.compName}（${t.isCarry ? "主C" : "副核/坦"}，${t.effPlace.toFixed(2)} 名）`}
                                className={`h-5 w-5 rounded object-cover ${
                                  t.isCarry
                                    ? "ring-1 ring-amber-400/90"
                                    : "ring-1 ring-slate-700"
                                }`}
                              />
                            ) : null
                          )}
                          <span className="ml-1 text-[10px] text-slate-400">
                            主C {slam.carryHits} / 坦核 {slam.otherHits}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => forgeItemFromBag(slam.recipe)}
                          className="shrink-0 rounded-md border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 transition hover:border-emerald-500/50 hover:bg-emerald-950/40"
                        >
                          標記已合
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* ==================== 區段 3：最匹配陣容推薦 ==================== */}
          <section className="rounded-2xl border border-slate-800 bg-[#101726] p-5 shadow-lg">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-white">
                🎯 最適合目前裝備的強勢陣容（{matchedComps.length}）
              </h3>
              <span className="text-[11px] text-slate-400">
                點擊任一陣容卡片展開完整主 C 出裝與轉陣備案
              </span>
            </div>

            {matchedComps.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-800 py-8 text-center text-xs text-slate-500">
                目前的散件／成裝組合暫時沒有高契合度的核心陣容，試著再補 1 個散件或取消「排除高轉職依賴陣」。
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                {matchedComps.map((row) => {
                  const isPinned = pinnedCompIds.includes(row.comp.comp_id);
                  const mainCarry =
                    row.comp.champion_previews?.find((u) => u.is_carry && u.unit_icon) ||
                    row.comp.champion_previews?.find((u) => u.unit_icon);

                  return (
                    <div
                      key={row.comp.comp_id}
                      onClick={() => onSelectComp(row.comp)}
                      data-testid="slam-matched-comp"
                      className="cursor-pointer rounded-xl border border-slate-800 bg-[#0b101c] p-3.5 text-xs transition hover:border-cyan-500/50 hover:bg-[#0f1627]"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          {mainCarry?.unit_icon && (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img
                              src={mainCarry.unit_icon}
                              alt={mainCarry.unit_name}
                              className="h-10 w-10 shrink-0 rounded-lg object-cover ring-2 ring-amber-400/80"
                            />
                          )}
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="truncate text-sm font-bold text-white">
                                {row.comp.comp_name}
                              </span>
                              {row.comp.spat_dependency !== null &&
                                row.comp.spat_dependency >= 0.45 && (
                                  <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                                    <ShieldAlert className="h-3 w-3" />
                                    依賴轉職
                                  </span>
                                )}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                              <span>
                                {onlyNoSpat ? "裸陣名次" : "貝氏名次"}{" "}
                                <strong className="font-mono text-emerald-300">
                                  {row.effPlace.toFixed(2)}
                                </strong>
                              </span>
                              <span>
                                前四{" "}
                                <strong className="font-mono text-sky-300">
                                  {row.comp.top4_rate.toFixed(1)}%
                                </strong>
                              </span>
                              <span>
                                主 C 覆蓋{" "}
                                <strong className="font-mono text-cyan-300">
                                  {row.carryCoveragePct}%
                                </strong>
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          {row.comp.team_planner_code && (
                            <button
                              type="button"
                              onClick={(e) =>
                                handleCopyCode(
                                  e,
                                  row.comp.comp_id,
                                  row.comp.team_planner_code
                                )
                              }
                              className="rounded-lg border border-slate-700 bg-slate-900 p-1.5 text-slate-300 hover:border-cyan-500/50 hover:text-cyan-300"
                              title="複製陣容碼"
                            >
                              {copiedCodeId === row.comp.comp_id ? (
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
                              onTogglePinComp(row.comp.comp_id);
                            }}
                            className={`rounded-lg border p-1.5 transition ${
                              isPinned
                                ? "border-amber-400/60 bg-amber-500/20 text-amber-300"
                                : "border-slate-700 bg-slate-900 text-slate-400 hover:border-amber-400/50 hover:text-amber-300"
                            }`}
                            title={isPinned ? "從本局備選列移除" : "釘選到本局備選列"}
                          >
                            <Pin className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* 命中裝備 vs 選秀優先補件 */}
                      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-800/80 pt-2.5 text-[11px]">
                        {row.slammedHits.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="text-emerald-400">已合命中:</span>
                            {row.slammedHits.map((s, i) => (
                              <span
                                key={`sl-${i}`}
                                className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-1.5 py-0.5 text-emerald-200"
                              >
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={s.itemIcon}
                                  alt={s.itemName}
                                  className="h-4 w-4 rounded-sm"
                                />
                                <span>{s.itemName}</span>
                              </span>
                            ))}
                          </div>
                        )}

                        {row.craftableHits.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="text-cyan-300">可立即合:</span>
                            {row.craftableHits.map((s, i) => (
                              <span
                                key={`cr-${i}`}
                                className="inline-flex items-center gap-1 rounded bg-cyan-500/15 px-1.5 py-0.5 text-cyan-100"
                              >
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={s.itemIcon}
                                  alt={s.itemName}
                                  className="h-4 w-4 rounded-sm"
                                />
                                <span>{s.itemName}</span>
                              </span>
                            ))}
                          </div>
                        )}

                        {row.missingComponents.length > 0 && (
                          <div className="ml-auto flex items-center gap-1 text-slate-400">
                            <span>選秀補:</span>
                            {row.missingComponents.map((cid, i) => (
                              /* eslint-disable-next-line @next/next/no-img-element */
                              <img
                                key={`ms-${cid}-${i}`}
                                src={COMPONENT_BY_ID[cid].icon}
                                alt={COMPONENT_BY_ID[cid].name}
                                title={COMPONENT_BY_ID[cid].name}
                                className="h-4 w-4 rounded-sm ring-1 ring-slate-700"
                              />
                            ))}
                          </div>
                        )}
                      </div>

                      {row.unusedSlammed.length > 0 && (
                        <div className="mt-1.5 text-[10px] text-amber-300/80">
                          注意：有 {row.unusedSlammed.length} 件已合成裝不在此陣容核心推薦中（
                          {row.unusedSlammed
                            .map((id) => RECIPE_BY_ID[id]?.name || id)
                            .join("、")}
                          ）
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
