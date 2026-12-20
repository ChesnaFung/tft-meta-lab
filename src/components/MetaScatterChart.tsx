"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  ResponsiveContainer,
  ScatterChart,
  Scatter,
  XAxis,
  YAxis,
  Tooltip,
  ReferenceLine,
  CartesianGrid,
} from "recharts";
import { ChampionPreview, CompositionStat } from "@/types/meta";

export interface ScoredComposition extends CompositionStat {
  custom_score: number;
  rank: number;
  tier: "S" | "A" | "B" | "C";
}

interface MetaScatterChartProps {
  data: ScoredComposition[];
  onSelectComp?: (comp: CompositionStat) => void;
}

type ScatterMode = "quadrant" | "hidden_gems";
type PointStyle = "avatar" | "bubble";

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

function sanitizeSvgId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, "_");
}

function pickCarryUnits(comp: CompositionStat): {
  mainCarry: ChampionPreview | null;
  secondaryUnit: ChampionPreview | null;
} {
  const previews = comp.champion_previews || [];
  if (previews.length === 0) {
    return { mainCarry: null, secondaryUnit: null };
  }

  const mainCarry =
    previews.find((p) => p.is_carry && p.unit_icon) ||
    previews.find((p) => p.unit_icon) ||
    previews[0] ||
    null;

  const others = previews.filter((p) => p !== mainCarry && p.unit_icon);
  const secondaryUnit =
    others.find((p) => p.is_carry) || others[0] || null;

  return { mainCarry, secondaryUnit };
}

function computeAvatarRadius(
  playCount: number,
  minCount: number,
  maxCount: number
): number {
  if (maxCount <= minCount) return 18;
  const sMin = Math.sqrt(Math.max(1, minCount));
  const sMax = Math.sqrt(Math.max(1, maxCount));
  const sVal = Math.sqrt(Math.max(1, playCount));
  const t = Math.max(0, Math.min(1, (sVal - sMin) / (sMax - sMin)));
  return 14 + t * 8; // 28px ~ 44px diameter
}

function computeBubbleRadius(
  playCount: number,
  minCount: number,
  maxCount: number
): number {
  if (maxCount <= minCount) return 10;
  const sMin = Math.sqrt(Math.max(1, minCount));
  const sMax = Math.sqrt(Math.max(1, maxCount));
  const sVal = Math.sqrt(Math.max(1, playCount));
  const t = Math.max(0, Math.min(1, (sVal - sMin) / (sMax - sMin)));
  return 5.5 + t * 10.5;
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
  main_carry: ChampionPreview | null;
  secondary_unit: ChampionPreview | null;
  has_duplicate_carry: boolean;
  quad_color: string;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: PlotPoint }>;
  mode: ScatterMode;
  medX: number;
  medY: number;
  clickable?: boolean;
}

function ScatterTooltipContent({
  active,
  payload,
  mode,
  medX,
  medY,
  clickable,
}: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const comp = payload[0].payload;
  const quad =
    mode === "quadrant"
      ? classifyQuadrant(comp.top4_rate, comp.win_rate, medX, medY)
      : classifyHiddenGem(comp.pick_rate_norm, comp.adj_avg_place, medX, medY);

  const previews = comp.champion_previews || [];

  return (
    <div className="w-76 max-w-[320px] rounded-xl border border-slate-700 bg-[#0d1424]/95 p-3.5 text-xs shadow-2xl backdrop-blur-md">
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

      {/* 陣容英雄頭像預覽列，滑過散點即可一眼認出整套陣容 */}
      {previews.length > 0 && (
        <div className="mb-2 flex items-center gap-1">
          {previews.slice(0, 7).map((u) =>
            u.unit_icon ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                key={u.unit_name}
                src={u.unit_icon}
                alt={u.unit_name}
                className={`h-6 w-6 rounded object-cover ${
                  u.is_carry
                    ? "ring-2 ring-amber-400/90"
                    : "ring-1 ring-slate-700"
                }`}
              />
            ) : (
              <div
                key={u.unit_name}
                className="flex h-6 w-6 items-center justify-center rounded bg-slate-800 text-[9px] font-bold text-slate-300 ring-1 ring-slate-700"
              >
                {u.unit_name.slice(0, 1)}
              </div>
            )
          )}
        </div>
      )}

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

      {clickable && (
        <div className="mt-2 border-t border-slate-800/80 pt-1.5 text-[10px] text-cyan-300/90">
          點擊頭像即可開啟主 C 出裝明細
        </div>
      )}
    </div>
  );
}

interface CustomPointShapeProps {
  cx?: number;
  cy?: number;
  payload?: PlotPoint;
  pointStyle: PointStyle;
  minCount: number;
  maxCount: number;
  hoveredId: string | null;
  onHoverEnter?: (id: string) => void;
  onHoverLeave?: (id: string) => void;
  onSelectComp?: (comp: CompositionStat) => void;
  mode: ScatterMode;
  isOverlay?: boolean;
}

function ScatterPointShape({
  cx,
  cy,
  payload,
  pointStyle,
  minCount,
  maxCount,
  hoveredId,
  onHoverEnter,
  onHoverLeave,
  onSelectComp,
  mode,
  isOverlay = false,
}: CustomPointShapeProps) {
  if (
    typeof cx !== "number" ||
    typeof cy !== "number" ||
    !Number.isFinite(cx) ||
    !Number.isFinite(cy) ||
    !payload
  ) {
    return null;
  }

  const isHovered = isOverlay || hoveredId === payload.comp_id;
  const isDimmed = !isOverlay && hoveredId !== null && !isHovered;
  const color = payload.quad_color;

  const baseR =
    pointStyle === "avatar"
      ? computeAvatarRadius(payload.play_count, minCount, maxCount)
      : computeBubbleRadius(payload.play_count, minCount, maxCount);
  const r = isHovered ? baseR + 4 : baseR;

  const handleEnter = isOverlay ? undefined : () => onHoverEnter?.(payload.comp_id);
  const handleLeave = isOverlay ? undefined : () => onHoverLeave?.(payload.comp_id);
  const handleClick = isOverlay ? undefined : () => onSelectComp?.(payload);

  if (pointStyle === "bubble") {
    return (
      <g
        style={{
          cursor: !isOverlay && onSelectComp ? "pointer" : "default",
          pointerEvents: isOverlay ? "none" : "auto",
          opacity: isDimmed ? 0.28 : 1,
          transition: "opacity 120ms ease",
        }}
        onMouseEnter={handleEnter}
        onMouseLeave={handleLeave}
        onClick={handleClick}
      >
        {isHovered && (
          <circle
            cx={cx}
            cy={cy}
            r={r + 4}
            fill="none"
            stroke={color}
            strokeOpacity={0.5}
            strokeWidth={3}
          />
        )}
        <circle
          cx={cx}
          cy={cy}
          r={r}
          fill={color}
          fillOpacity={isHovered ? 0.96 : 0.82}
          stroke={isHovered ? "#f8fafc" : "#0f172a"}
          strokeWidth={isHovered ? 2.5 : 1.5}
        />
      </g>
    );
  }

  const mainCarry = payload.main_carry;
  const secondary = payload.has_duplicate_carry ? payload.secondary_unit : null;
  const safeId = sanitizeSvgId(
    `${mode}_${isOverlay ? "ov_" : ""}${payload.comp_id}`
  );
  const mainClipId = `scatter_main_${safeId}`;
  const subClipId = `scatter_sub_${safeId}`;

  const innerR = Math.max(8, r - 2.2);
  const fallbackText = (mainCarry?.unit_name || payload.comp_name || "?").slice(
    0,
    2
  );

  // 若有多套陣容共用同一個主 C，在右下角疊上副 C / 次要核心小頭像以便秒分！
  const subR = Math.max(7, Math.min(9.5, r * 0.44));
  const subCx = cx + r * 0.68;
  const subCy = cy + r * 0.64;

  return (
    <g
      style={{
        cursor: !isOverlay && onSelectComp ? "pointer" : "default",
        pointerEvents: isOverlay ? "none" : "auto",
        opacity: isDimmed ? 0.25 : 1,
        transition: "opacity 120ms ease",
      }}
      onMouseEnter={handleEnter}
      onMouseLeave={handleLeave}
      onClick={handleClick}
      data-testid={isOverlay ? undefined : "scatter-avatar-node"}
    >
      <defs>
        <clipPath id={mainClipId} clipPathUnits="userSpaceOnUse">
          <circle cx={cx} cy={cy} r={innerR} />
        </clipPath>
        {secondary?.unit_icon && (
          <clipPath id={subClipId} clipPathUnits="userSpaceOnUse">
            <circle cx={subCx} cy={subCy} r={subR - 1.5} />
          </clipPath>
        )}
      </defs>

      {/* Hover 外光圈 */}
      {isHovered && (
        <circle
          cx={cx}
          cy={cy}
          r={r + 5}
          fill={color}
          fillOpacity={0.2}
          stroke={color}
          strokeOpacity={0.75}
          strokeWidth={2}
        />
      )}

      {/* 深色外襯底，避免頭像彼此重疊時糊成一團 */}
      <circle
        cx={cx}
        cy={cy}
        r={r + 1.5}
        fill="#0b101c"
        stroke={isHovered ? "#f8fafc" : "#0b101c"}
        strokeWidth={isHovered ? 1.5 : 0}
      />

      {/* 頭像底色與文字備援 */}
      <circle cx={cx} cy={cy} r={innerR} fill="#1e293b" />
      <text
        x={cx}
        y={cy}
        textAnchor="middle"
        dominantBaseline="central"
        fill="#e2e8f0"
        fontSize={Math.max(8, Math.round(innerR * 0.72))}
        fontWeight={700}
      >
        {fallbackText}
      </text>

      {/* 主 C 圓形裁切頭像 */}
      {mainCarry?.unit_icon && (
        <image
          href={mainCarry.unit_icon}
          x={cx - innerR}
          y={cy - innerR}
          width={innerR * 2}
          height={innerR * 2}
          preserveAspectRatio="xMidYMid slice"
          clipPath={`url(#${mainClipId})`}
        />
      )}

      {/* 象限色環（保留原本綠/藍/黃/紅一眼辨識強弱的優勢） */}
      <circle
        cx={cx}
        cy={cy}
        r={r - 0.5}
        fill="none"
        stroke={color}
        strokeWidth={isHovered ? 3 : 2.5}
      />

      {/* 同主 C 多套變陣時的副核心角標 */}
      {secondary?.unit_icon && (
        <g pointerEvents="none">
          <circle cx={subCx} cy={subCy} r={subR} fill="#0b101c" />
          <circle cx={subCx} cy={subCy} r={subR - 1.5} fill="#1e293b" />
          <image
            href={secondary.unit_icon}
            x={subCx - (subR - 1.5)}
            y={subCy - (subR - 1.5)}
            width={(subR - 1.5) * 2}
            height={(subR - 1.5) * 2}
            preserveAspectRatio="xMidYMid slice"
            clipPath={`url(#${subClipId})`}
          />
          <circle
            cx={subCx}
            cy={subCy}
            r={subR - 0.75}
            fill="none"
            stroke={color}
            strokeWidth={1.3}
          />
        </g>
      )}
    </g>
  );
}

export default function MetaScatterChart({
  data,
  onSelectComp,
}: MetaScatterChartProps) {
  const [mounted, setMounted] = useState(false);
  const [mode, setMode] = useState<ScatterMode>("quadrant");
  const [pointStyle, setPointStyle] = useState<PointStyle>("avatar");
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const baseData = useMemo(
    () =>
      data.map((d) => ({
        ...d,
        pick_rate_norm: normalizePickRate(d.pick_rate),
        ...pickCarryUnits(d),
      })),
    [data]
  );

  const metrics = useMemo(() => {
    if (baseData.length === 0) {
      return {
        medTop4: 50,
        medWin: 12.5,
        medPick: 0.2,
        medPlace: 4.5,
        minCount: 100,
        maxCount: 1000,
        top4Domain: [30, 70] as [number, number],
        winDomain: [0, 30] as [number, number],
        pickDomain: [0, 0.8] as [number, number],
        placeDomain: [3.9, 5.1] as [number, number],
      };
    }

    const top4Vals = baseData.map((d) => d.top4_rate);
    const winVals = baseData.map((d) => d.win_rate);
    const pickVals = baseData.map((d) => d.pick_rate_norm);
    const placeVals = baseData.map((d) => d.adj_avg_place);
    const countVals = baseData.map((d) => d.play_count);

    const maxPick = Math.max(...pickVals);
    const minPlace = Math.min(...placeVals);
    const maxPlace = Math.max(...placeVals);

    return {
      medTop4: getMedian(top4Vals),
      medWin: getMedian(winVals),
      medPick: getMedian(pickVals),
      medPlace: getMedian(placeVals),
      minCount: Math.min(...countVals),
      maxCount: Math.max(...countVals),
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
  }, [baseData]);

  const isQuadrant = mode === "quadrant";
  const medX = isQuadrant ? metrics.medTop4 : metrics.medPick;
  const medY = isQuadrant ? metrics.medWin : metrics.medPlace;

  // 標記同主 C 重複套數，並讓大頭像墊底、小頭像與目前滑過的頭像浮在最上層
  const plotData: PlotPoint[] = useMemo(() => {
    const carryCounts = new Map<string, number>();
    for (const d of baseData) {
      const key = d.mainCarry?.unit_icon || d.mainCarry?.unit_name || "";
      if (!key) continue;
      carryCounts.set(key, (carryCounts.get(key) || 0) + 1);
    }

    const enriched: PlotPoint[] = baseData.map((d) => {
      const key = d.mainCarry?.unit_icon || d.mainCarry?.unit_name || "";
      const quad = isQuadrant
        ? classifyQuadrant(
            d.top4_rate,
            d.win_rate,
            metrics.medTop4,
            metrics.medWin
          )
        : classifyHiddenGem(
            d.pick_rate_norm,
            d.adj_avg_place,
            metrics.medPick,
            metrics.medPlace
          );
      return {
        ...d,
        main_carry: d.mainCarry,
        secondary_unit: d.secondaryUnit,
        has_duplicate_carry: key ? (carryCounts.get(key) || 0) > 1 : false,
        quad_color: quad.color,
      };
    });

    // 場數大的墊底、小頭像在上面避免被遮擋；保持穩定排序以避免 hover 時 DOM 重排造成閃爍
    return enriched.sort((a, b) => b.play_count - a.play_count);
  }, [baseData, isQuadrant, metrics]);

  const hoveredPoint = useMemo(
    () => (hoveredId ? plotData.find((d) => d.comp_id === hoveredId) || null : null),
    [plotData, hoveredId]
  );

  const handleHoverEnter = (id: string) => setHoveredId(id);
  const handleHoverLeave = (id: string) =>
    setHoveredId((prev) => (prev === id ? null : prev));

  const hasDuplicateCarry = useMemo(
    () => plotData.some((d) => d.has_duplicate_carry),
    [plotData]
  );

  return (
    <div className="rounded-2xl border border-slate-800 bg-[#101726] p-5 shadow-lg">
      <div className="mb-4 flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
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

            {/* 散點顯示樣式切換：主C頭像 / 純氣泡 */}
            <div className="inline-flex rounded-xl border border-slate-700 bg-[#0b101c] p-0.5 text-xs">
              <button
                type="button"
                data-testid="scatter-style-avatar"
                onClick={() => setPointStyle("avatar")}
                className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                  pointStyle === "avatar"
                    ? "bg-slate-700 text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                主 C 頭像
              </button>
              <button
                type="button"
                data-testid="scatter-style-bubble"
                onClick={() => setPointStyle("bubble")}
                className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                  pointStyle === "bubble"
                    ? "bg-slate-700 text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                氣泡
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
                ）｜頭像大小：對局場數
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
            {pointStyle === "avatar" && hasDuplicateCarry && (
              <span className="ml-1 text-slate-500">
                ｜右下小角標＝同主 C 變陣的副核
              </span>
            )}
            {onSelectComp && (
              <span className="ml-1 text-cyan-400/80">
                ｜點擊可看主 C 出裝
              </span>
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
      <div className="relative h-[440px] w-full min-w-0">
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
            <ScatterChart margin={{ top: 28, right: 34, bottom: 28, left: 16 }}>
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
                  offset: -14,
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
                  offset: -2,
                  fill: "#cbd5e1",
                  fontSize: 12,
                }}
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
                    clickable={Boolean(onSelectComp)}
                  />
                }
              />
              <Scatter
                name="TFT 陣容"
                data={plotData}
                isAnimationActive={false}
                shape={(props: unknown) => {
                  const p = props as { cx?: number; cy?: number; payload?: PlotPoint };
                  return (
                    <ScatterPointShape
                      cx={p.cx}
                      cy={p.cy}
                      payload={p.payload}
                      pointStyle={pointStyle}
                      minCount={metrics.minCount}
                      maxCount={metrics.maxCount}
                      hoveredId={hoveredId}
                      onHoverEnter={handleHoverEnter}
                      onHoverLeave={handleHoverLeave}
                      onSelectComp={onSelectComp}
                      mode={mode}
                    />
                  );
                }}
              />
              {/* 固定掛載的最上層高亮圖層（避免條件掛載造成 Tooltip 重置） */}
              <Scatter
                name="highlight"
                data={hoveredPoint ? [hoveredPoint] : []}
                isAnimationActive={false}
                legendType="none"
                tooltipType="none"
                shape={(props: unknown) => {
                  const p = props as { cx?: number; cy?: number; payload?: PlotPoint };
                  return (
                    <ScatterPointShape
                      cx={p.cx}
                      cy={p.cy}
                      payload={p.payload}
                      pointStyle={pointStyle}
                      minCount={metrics.minCount}
                      maxCount={metrics.maxCount}
                      hoveredId={hoveredId}
                      mode={mode}
                      isOverlay
                    />
                  );
                }}
              />
            </ScatterChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}
