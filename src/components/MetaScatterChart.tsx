"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  ResponsiveContainer,
  ScatterChart,
  Scatter,
  XAxis,
  YAxis,
  ZAxis,
  Tooltip,
  ReferenceLine,
  Cell,
  CartesianGrid,
} from "recharts";
import { CompositionStat } from "@/types/meta";

export interface ScoredComposition extends CompositionStat {
  custom_score: number;
  rank: number;
  tier: "S" | "A" | "B" | "C";
}

interface MetaScatterChartProps {
  data: ScoredComposition[];
}

type ScatterMode = "quadrant" | "hidden_gems";

function getMedian(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0
    ? sorted[mid]
    : Number(((sorted[mid - 1] + sorted[mid]) / 2).toFixed(2));
}

function normalizePickRate(val: number): number {
  return val > 2 ? Number((val / 100).toFixed(3)) : Number(val.toFixed(3));
}

export function classifyQuadrant(
  top4: number,
  win: number,
  medTop4: number,
  medWin: number
): { label: string; color: string; badgeClass: string } {
  if (top4 >= medTop4 && win >= medWin) {
    return {
      label: "👑 版本答案",
      color: "#10b981",
      badgeClass: "bg-emerald-500/20 text-emerald-300 border-emerald-500/40",
    };
  }
  if (top4 >= medTop4 && win < medWin) {
    return {
      label: "🛡️ 穩分爛分王",
      color: "#38bdf8",
      badgeClass: "bg-sky-500/20 text-sky-300 border-sky-500/40",
    };
  }
  if (top4 < medTop4 && win >= medWin) {
    return {
      label: "🎲 高風險高回報",
      color: "#f59e0b",
      badgeClass: "bg-amber-500/20 text-amber-300 border-amber-500/40",
    };
  }
  return {
    label: "⚠️ 版本陷阱",
    color: "#f43f5e",
    badgeClass: "bg-rose-500/20 text-rose-300 border-rose-500/40",
  };
}

export function classifyHiddenGem(
  pickRate: number,
  adjPlace: number,
  medPick: number,
  medPlace: number
): { label: string; color: string; badgeClass: string } {
  // 名次越小越強 (adjPlace <= medPlace)
  if (pickRate <= medPick && adjPlace <= medPlace) {
    return {
      label: "💎 冷門上分密碼",
      color: "#10b981",
      badgeClass: "bg-emerald-500/20 text-emerald-300 border-emerald-500/40",
    };
  }
  if (pickRate > medPick && adjPlace <= medPlace) {
    return {
      label: "🔥 熱門內捲答案",
      color: "#38bdf8",
      badgeClass: "bg-sky-500/20 text-sky-300 border-sky-500/40",
    };
  }
  if (pickRate <= medPick && adjPlace > medPlace) {
    return {
      label: "❄️ 邊緣冷門陣",
      color: "#f59e0b",
      badgeClass: "bg-amber-500/20 text-amber-300 border-amber-500/40",
    };
  }
  return {
    label: "🪤 熱門內捲陷阱",
    color: "#f43f5e",
    badgeClass: "bg-rose-500/20 text-rose-300 border-rose-500/40",
  };
}

interface PlotPoint extends ScoredComposition {
  pick_rate_norm: number;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: PlotPoint }>;
  mode: ScatterMode;
  medX: number;
  medY: number;
}

function ScatterTooltipContent({
  active,
  payload,
  mode,
  medX,
  medY,
}: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const comp = payload[0].payload;
  const quad =
    mode === "quadrant"
      ? classifyQuadrant(comp.top4_rate, comp.win_rate, medX, medY)
      : classifyHiddenGem(comp.pick_rate_norm, comp.adj_avg_place, medX, medY);

  return (
    <div className="w-76 rounded-xl border border-slate-700 bg-[#0d1424]/95 p-3.5 text-xs shadow-2xl backdrop-blur-md">
      <div className="mb-1.5 flex items-start justify-between gap-2">
        <div className="font-bold text-white">
          #{comp.rank} {comp.comp_name}
        </div>
        <span
          className={`shrink-0 rounded border px-1.5 py-0.5 text-[11px] font-medium ${quad.badgeClass}`}
        >
          {quad.label}
        </span>
      </div>
      {comp.core_traits.length > 0 && (
        <div className="mb-2 text-[11px] text-slate-400">
          羈絆：{comp.core_traits.join(" · ")}
        </div>
      )}
      <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 border-t border-slate-800 pt-2 text-slate-300">
        <div>
          綜合評分：
          <span className="font-mono font-bold text-cyan-300">
            {comp.custom_score.toFixed(1)}
          </span>
        </div>
        <div>
          每局出場：
          <span className="font-mono font-semibold text-white">
            {comp.pick_rate_norm.toFixed(2)} ({comp.play_count.toLocaleString()})
          </span>
        </div>
        <div>
          貝氏名次：
          <span className="font-mono font-semibold text-emerald-300">
            {comp.adj_avg_place.toFixed(2)}
          </span>
        </div>
        <div>
          波動標準差：
          <span className="font-mono text-amber-200">
            {comp.place_std_dev !== null
              ? `σ ${comp.place_std_dev.toFixed(2)}`
              : "-"}
          </span>
        </div>
        <div>
          前四率：
          <span className="font-mono font-semibold text-sky-300">
            {comp.top4_rate.toFixed(1)}%
          </span>
        </div>
        <div>
          吃雞率：
          <span className="font-mono font-semibold text-amber-300">
            {comp.win_rate.toFixed(1)}%
          </span>
        </div>
      </div>
    </div>
  );
}

export default function MetaScatterChart({ data }: MetaScatterChartProps) {
  const [mounted, setMounted] = useState(false);
  const [mode, setMode] = useState<ScatterMode>("quadrant");

  useEffect(() => {
    setMounted(true);
  }, []);

  const plotData: PlotPoint[] = useMemo(
    () =>
      data.map((d) => ({
        ...d,
        pick_rate_norm: normalizePickRate(d.pick_rate),
      })),
    [data]
  );

  const metrics = useMemo(() => {
    if (plotData.length === 0) {
      return {
        medTop4: 50,
        medWin: 12.5,
        medPick: 0.2,
        medPlace: 4.5,
        top4Domain: [30, 70] as [number, number],
        winDomain: [0, 30] as [number, number],
        pickDomain: [0, 0.8] as [number, number],
        placeDomain: [3.9, 5.1] as [number, number],
      };
    }

    const top4Vals = plotData.map((d) => d.top4_rate);
    const winVals = plotData.map((d) => d.win_rate);
    const pickVals = plotData.map((d) => d.pick_rate_norm);
    const placeVals = plotData.map((d) => d.adj_avg_place);

    const maxPick = Math.max(...pickVals);
    const minPlace = Math.min(...placeVals);
    const maxPlace = Math.max(...placeVals);

    return {
      medTop4: getMedian(top4Vals),
      medWin: getMedian(winVals),
      medPick: getMedian(pickVals),
      medPlace: getMedian(placeVals),
      top4Domain: [
        Math.max(0, Math.floor(Math.min(...top4Vals) - 3)),
        Math.min(100, Math.ceil(Math.max(...top4Vals) + 3)),
      ] as [number, number],
      winDomain: [
        Math.max(0, Math.floor(Math.min(...winVals) - 2)),
        Math.min(100, Math.ceil(Math.max(...winVals) + 3)),
      ] as [number, number],
      pickDomain: [
        0,
        Number(Math.max(0.2, maxPick * 1.12).toFixed(2)),
      ] as [number, number],
      placeDomain: [
        Number(Math.max(3.0, minPlace - 0.12).toFixed(2)),
        Number(Math.min(6.0, maxPlace + 0.12).toFixed(2)),
      ] as [number, number],
    };
  }, [plotData]);

  const isQuadrant = mode === "quadrant";
  const medX = isQuadrant ? metrics.medTop4 : metrics.medPick;
  const medY = isQuadrant ? metrics.medWin : metrics.medPlace;

  return (
    <div className="rounded-2xl border border-slate-800 bg-[#101726] p-5 shadow-lg">
      <div className="mb-4 flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-base font-bold text-white">
              {isQuadrant
                ? "穩分 vs 吃雞 四象限散點分析圖"
                : "💎 尋寶散點圖：同行擁擠度 vs 貝氏強度（Hidden Gems）"}
            </h2>
            {/* 雙視角切換按鈕 */}
            <div className="inline-flex rounded-xl border border-slate-700 bg-[#0b101c] p-0.5 text-xs">
              <button
                type="button"
                data-testid="scatter-mode-quadrant"
                onClick={() => setMode("quadrant")}
                className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                  isQuadrant
                    ? "bg-cyan-500 text-slate-950"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                🎯 穩分 vs 吃雞
              </button>
              <button
                type="button"
                data-testid="scatter-mode-hidden"
                onClick={() => setMode("hidden_gems")}
                className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                  !isQuadrant
                    ? "bg-emerald-500 text-slate-950"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                💎 尋寶（冷門上分密碼）
              </button>
            </div>
          </div>

          <p className="mt-1 text-xs text-slate-400">
            {isQuadrant ? (
              <>
                X 軸：前四率（中位數{" "}
                <span className="font-mono text-slate-200">
                  {metrics.medTop4.toFixed(1)}%
                </span>
                ）｜Y 軸：吃雞率（中位數{" "}
                <span className="font-mono text-slate-200">
                  {metrics.medWin.toFixed(1)}%
                </span>
                ）｜氣泡大小：對局場數
              </>
            ) : (
              <>
                X 軸：每局出場率（越左越無人搶，中位數{" "}
                <span className="font-mono text-slate-200">
                  {metrics.medPick.toFixed(2)}
                </span>
                ）｜Y 軸：貝氏修正名次（已反轉，越上越強，中位數{" "}
                <span className="font-mono text-slate-200">
                  {metrics.medPlace.toFixed(2)}
                </span>
                ）
              </>
            )}
          </p>
        </div>

        {/* 四象限圖例 */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {isQuadrant ? (
            <>
              <span className="flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-emerald-300">
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                👑 版本答案
              </span>
              <span className="flex items-center gap-1.5 rounded-full border border-sky-500/30 bg-sky-500/10 px-2.5 py-1 text-sky-300">
                <span className="h-2 w-2 rounded-full bg-sky-400" />
                🛡️ 穩分爛分王
              </span>
              <span className="flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-amber-300">
                <span className="h-2 w-2 rounded-full bg-amber-400" />
                🎲 高風險高回報
              </span>
              <span className="flex items-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-rose-300">
                <span className="h-2 w-2 rounded-full bg-rose-400" />
                ⚠️ 版本陷阱
              </span>
            </>
          ) : (
            <>
              <span className="flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-emerald-300">
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                💎 冷門上分密碼
              </span>
              <span className="flex items-center gap-1.5 rounded-full border border-sky-500/30 bg-sky-500/10 px-2.5 py-1 text-sky-300">
                <span className="h-2 w-2 rounded-full bg-sky-400" />
                🔥 熱門內捲答案
              </span>
              <span className="flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-amber-300">
                <span className="h-2 w-2 rounded-full bg-amber-400" />
                ❄️ 邊緣冷門陣
              </span>
              <span className="flex items-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-rose-300">
                <span className="h-2 w-2 rounded-full bg-rose-400" />
                🪤 熱門內捲陷阱
              </span>
            </>
          )}
        </div>
      </div>

      {/* 四角象限浮水印標籤 + Recharts 畫布 */}
      <div className="relative h-[420px] w-full min-w-0">
        {isQuadrant ? (
          <>
            <div className="pointer-events-none absolute left-16 top-3 z-10 rounded bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-300/80">
              🎲 左上：高風險高回報
            </div>
            <div className="pointer-events-none absolute right-5 top-3 z-10 rounded bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300/80">
              👑 右上：版本答案
            </div>
            <div className="pointer-events-none absolute bottom-12 left-16 z-10 rounded bg-rose-500/10 px-2 py-0.5 text-[11px] font-medium text-rose-300/80">
              ⚠️ 左下：版本陷阱
            </div>
            <div className="pointer-events-none absolute bottom-12 right-5 z-10 rounded bg-sky-500/10 px-2 py-0.5 text-[11px] font-medium text-sky-300/80">
              🛡️ 右下：穩分爛分王
            </div>
          </>
        ) : (
          <>
            <div className="pointer-events-none absolute left-16 top-3 z-10 rounded bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
              💎 左上：冷門上分密碼（強勢＋無人搶）
            </div>
            <div className="pointer-events-none absolute right-5 top-3 z-10 rounded bg-sky-500/10 px-2 py-0.5 text-[11px] font-medium text-sky-300/85">
              🔥 右上：熱門內捲答案（強勢但同行多）
            </div>
            <div className="pointer-events-none absolute bottom-12 left-16 z-10 rounded bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-300/80">
              ❄️ 左下：邊緣冷門陣
            </div>
            <div className="pointer-events-none absolute bottom-12 right-5 z-10 rounded bg-rose-500/10 px-2 py-0.5 text-[11px] font-medium text-rose-300/85">
              🪤 右下：熱門內捲陷阱（慎選！）
            </div>
          </>
        )}

        {!mounted ? (
          <div className="flex h-full items-center justify-center text-sm text-slate-500">
            正在載入散點圖表...
          </div>
        ) : plotData.length === 0 ? (
          <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-slate-800 text-sm text-slate-400">
            沒有符合目前篩選條件的陣容，請放寬搜尋關鍵字或降低最低場數門檻。
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <ScatterChart margin={{ top: 20, right: 24, bottom: 24, left: 8 }}>
              <CartesianGrid
                stroke="#1e293b"
                strokeDasharray="3 3"
                opacity={0.7}
              />
              <XAxis
                type="number"
                dataKey={isQuadrant ? "top4_rate" : "pick_rate_norm"}
                name={isQuadrant ? "前四率" : "每局出場率"}
                unit={isQuadrant ? "%" : ""}
                domain={isQuadrant ? metrics.top4Domain : metrics.pickDomain}
                tick={{ fill: "#94a3b8", fontSize: 12 }}
                axisLine={{ stroke: "#334155" }}
                tickLine={{ stroke: "#334155" }}
                label={{
                  value: isQuadrant
                    ? "前四率 Top 4 (%)"
                    : "每局出場率 Pick Rate（越左越冷門無人搶）",
                  position: "insideBottom",
                  offset: -12,
                  fill: "#cbd5e1",
                  fontSize: 12,
                }}
              />
              <YAxis
                type="number"
                dataKey={isQuadrant ? "win_rate" : "adj_avg_place"}
                name={isQuadrant ? "吃雞率" : "貝氏修正名次"}
                unit={isQuadrant ? "%" : ""}
                reversed={!isQuadrant}
                domain={isQuadrant ? metrics.winDomain : metrics.placeDomain}
                tick={{ fill: "#94a3b8", fontSize: 12 }}
                axisLine={{ stroke: "#334155" }}
                tickLine={{ stroke: "#334155" }}
                label={{
                  value: isQuadrant
                    ? "吃雞率 Win (%)"
                    : "貝氏修正名次（越上方越強）",
                  angle: -90,
                  position: "insideLeft",
                  offset: 4,
                  fill: "#cbd5e1",
                  fontSize: 12,
                }}
              />
              <ZAxis
                type="number"
                dataKey="play_count"
                range={[75, 750]}
                name="場數"
              />
              <ReferenceLine
                x={medX}
                stroke="#64748b"
                strokeDasharray="5 5"
                strokeWidth={1.5}
              />
              <ReferenceLine
                y={medY}
                stroke="#64748b"
                strokeDasharray="5 5"
                strokeWidth={1.5}
              />
              <Tooltip
                cursor={{ strokeDasharray: "3 3", stroke: "#475569" }}
                content={
                  <ScatterTooltipContent
                    mode={mode}
                    medX={medX}
                    medY={medY}
                  />
                }
              />
              <Scatter name="TFT 陣容" data={plotData} fillOpacity={0.82}>
                {plotData.map((entry) => {
                  const quad = isQuadrant
                    ? classifyQuadrant(
                        entry.top4_rate,
                        entry.win_rate,
                        metrics.medTop4,
                        metrics.medWin
                      )
                    : classifyHiddenGem(
                        entry.pick_rate_norm,
                        entry.adj_avg_place,
                        metrics.medPick,
                        metrics.medPlace
                      );
                  return (
                    <Cell
                      key={entry.comp_id}
                      fill={quad.color}
                      stroke="#0f172a"
                      strokeWidth={1.5}
                    />
                  );
                })}
              </Scatter>
            </ScatterChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}
