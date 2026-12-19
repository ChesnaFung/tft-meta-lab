"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  ExternalLink,
  GitCompareArrows,
  ScrollText,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Swords,
  Globe,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ReferenceLine,
  Cell,
  CartesianGrid,
  LabelList,
} from "recharts";
import {
  ItemCategory,
  PatchCompareResponse,
  PatchNoteChange,
} from "@/types/meta";

function NoteBadge({ note }: { note: PatchNoteChange }) {
  const cls =
    note.direction === "buff"
      ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
      : note.direction === "nerf"
      ? "border-rose-500/40 bg-rose-500/15 text-rose-300"
      : "border-amber-500/40 bg-amber-500/15 text-amber-300";
  const prefix =
    note.direction === "buff" ? "▲ 強化" : note.direction === "nerf" ? "▼ 削弱" : "◆ 調整";

  return (
    <span
      className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-medium ${cls}`}
      title={note.summary}
    >
      <span>{prefix}</span>
      <span>{note.target_name}</span>
    </span>
  );
}

export default function PatchComparePanel() {
  const [data, setData] = useState<PatchCompareResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [fromDate, setFromDate] = useState<string>("");
  const [toDate, setToDate] = useState<string>("");
  const [minGames, setMinGames] = useState<number>(150);
  const [subTab, setSubTab] = useState<"comps" | "items" | "notes">("comps");
  const [itemCat, setItemCat] = useState<"all" | ItemCategory>("all");
  const [mounted, setMounted] = useState<boolean>(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const params = new URLSearchParams();
    if (fromDate) params.set("from", fromDate);
    if (toDate) params.set("to", toDate);

    fetch(`/api/compare?${params.toString()}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((json: PatchCompareResponse) => {
        if (cancelled) return;
        setData(json);
        if (!fromDate && json.from_snapshot) {
          setFromDate(json.from_snapshot.snapshot_date);
        }
        if (!toDate && json.to_snapshot) {
          setToDate(json.to_snapshot.snapshot_date);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [fromDate, toDate]);

  const filteredComps = useMemo(() => {
    if (!data) return [];
    return data.matched_comps.filter(
      (c) => c.from_play_count >= minGames && c.to_play_count >= minGames
    );
  }, [data, minGames]);

  const filteredItems = useMemo(() => {
    if (!data) return [];
    return data.matched_items.filter((it) => {
      if (it.from_play_count < 300 || it.to_play_count < 300) return false;
      if (itemCat !== "all" && it.item_category !== itemCat) return false;
      return true;
    });
  }, [data, itemCat]);

  // 準備 Recharts 雙向變動條形圖數據（前 6 贏家 + 前 6 輸家，X 軸以主 C 頭像與名稱代表該陣）
  const chartData = useMemo(() => {
    if (filteredComps.length === 0) return [];
    const winners = filteredComps.filter((c) => c.adj_place_diff < 0).slice(0, 6);
    const losers = [...filteredComps]
      .filter((c) => c.adj_place_diff > 0)
      .reverse()
      .slice(0, 6)
      .reverse();

    const combined = [...winners, ...losers];
    return combined.map((c) => {
      return {
        name: c.comp_name,
        carryIcon: c.carry_icon || "",
        fullName: c.comp_name,
        rawDiff: Number(c.adj_place_diff.toFixed(2)),
        fromPlace: c.from_adj_place,
        toPlace: c.to_adj_place,
      };
    });
  }, [filteredComps]);

  if (loading && !data) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-[#101726] py-16 text-center text-sm text-slate-400">
        正在載入雙版本對比與更新公告歸因分析...
      </div>
    );
  }

  if (!data || data.available_snapshots.length < 2) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-700 bg-[#101726] p-10 text-center text-sm text-slate-400">
        目前資料庫只有 1 份快照，需要至少 2 個不同日期 / 版本的快照才能進行雙版本對比。請在改版後點擊右上角「一鍵更新數據」累積第二份快照！
      </div>
    );
  }

  const topWinner = filteredComps[0] || null;
  const topLoser =
    filteredComps.length > 0 ? filteredComps[filteredComps.length - 1] : null;
  const topItemWinner = filteredItems[0] || null;
  const topItemLoser =
    filteredItems.length > 0 ? filteredItems[filteredItems.length - 1] : null;

  const fromLabel = data.from_snapshot
    ? `Patch ${data.from_snapshot.patch} (${data.from_snapshot.snapshot_date})`
    : fromDate;
  const toLabel = data.to_snapshot
    ? `Patch ${data.to_snapshot.patch} (${data.to_snapshot.snapshot_date})`
    : toDate;

  return (
    <div className="space-y-5">
      {/* 雙版本選擇器與公告總覽 */}
      <section className="rounded-2xl border border-slate-800 bg-[#101726] p-5 shadow-lg">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-white">
              <GitCompareArrows className="h-5 w-5 text-cyan-400" />
              <span>雙版本實測數據對比 & 更新公告因果歸因</span>
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              自動對齊前後兩個版本的陣容與裝備貝氏修正名次，並交叉匹配官方版本更新公告中的 Buff / Nerf 改動條目。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <select
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              data-testid="compare-from-select"
              className="rounded-xl border border-slate-700 bg-[#0b101c] px-3 py-2 font-mono text-slate-200 focus:border-cyan-500 focus:outline-none"
              aria-label="選擇基準舊版本"
            >
              {data.available_snapshots.map((s) => (
                <option key={`from-${s.snapshot_date}`} value={s.snapshot_date}>
                  舊版：Patch {s.patch} ({s.snapshot_date})
                </option>
              ))}
            </select>

            <ArrowRight className="h-4 w-4 text-cyan-400" />

            <select
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              data-testid="compare-to-select"
              className="rounded-xl border border-cyan-500/40 bg-[#0b101c] px-3 py-2 font-mono font-semibold text-cyan-200 focus:border-cyan-400 focus:outline-none"
              aria-label="選擇對比新版本"
            >
              {data.available_snapshots.map((s) => (
                <option key={`to-${s.snapshot_date}`} value={s.snapshot_date}>
                  新版：Patch {s.patch} ({s.snapshot_date})
                </option>
              ))}
            </select>

            <select
              value={minGames}
              onChange={(e) => setMinGames(Number(e.target.value))}
              className="rounded-xl border border-slate-700 bg-[#0b101c] px-3 py-2 text-slate-300 focus:outline-none"
              aria-label="最低場數門檻"
            >
              <option value={0}>全部陣容 (0+ 場)</option>
              <option value={150}>最低 150 場 (推薦)</option>
              <option value={500}>主流 500+ 場</option>
              <option value={2000}>熱門 2000+ 場</option>
            </select>
          </div>
        </div>

        {/* 官方公告核心背景摘要 */}
        {data.patch_notes && (
          <div className="mt-4 flex flex-col justify-between gap-3 rounded-xl border border-indigo-500/30 bg-indigo-950/20 p-3.5 text-xs sm:flex-row sm:items-center">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 font-bold text-indigo-200">
                <ScrollText className="h-4 w-4 text-indigo-400" />
                <span>
                  Patch {data.patch_notes.patch} 官方改版主軸
                </span>
                {data.patch_notes.hotfix_note && (
                  <span className="rounded bg-amber-500/20 px-2 py-0.5 text-[11px] font-medium text-amber-300">
                    {data.patch_notes.hotfix_note}
                  </span>
                )}
              </div>
              <p className="leading-relaxed text-slate-300">
                {data.patch_notes.overview}
              </p>
            </div>
            {data.patch_notes.source_url && (
              <a
                href={data.patch_notes.source_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-indigo-400/40 bg-indigo-500/15 px-3 py-1.5 font-semibold text-indigo-200 transition hover:bg-indigo-500/25"
              >
                <span>Riot 官方公告</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
        )}
      </section>

      {/* 四大版本變化重點卡片 */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/15 p-4">
          <div className="flex items-center justify-between text-xs text-emerald-300">
            <span>🚀 版本最大贏家</span>
            <TrendingUp className="h-4 w-4" />
          </div>
          <div className="mt-2 truncate text-base font-bold text-white">
            {topWinner ? topWinner.comp_name : "-"}
          </div>
          {topWinner && (
            <div className="mt-1 font-mono text-xs text-emerald-300">
              {topWinner.from_adj_place.toFixed(2)} →{" "}
              {topWinner.to_adj_place.toFixed(2)}（▲ 進步{" "}
              {Math.abs(topWinner.adj_place_diff).toFixed(2)} 名）
            </div>
          )}
        </div>

        <div className="rounded-xl border border-rose-500/30 bg-rose-950/15 p-4">
          <div className="flex items-center justify-between text-xs text-rose-300">
            <span>📉 版本最大輸家</span>
            <TrendingDown className="h-4 w-4" />
          </div>
          <div className="mt-2 truncate text-base font-bold text-white">
            {topLoser ? topLoser.comp_name : "-"}
          </div>
          {topLoser && (
            <div className="mt-1 font-mono text-xs text-rose-300">
              {topLoser.from_adj_place.toFixed(2)} →{" "}
              {topLoser.to_adj_place.toFixed(2)}（▼ 退步 +
              {topLoser.adj_place_diff.toFixed(2)} 名）
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#101726] p-4">
          <div className="flex items-center justify-between text-xs text-amber-300">
            <span>🏺 裝備最大升跌</span>
            <Swords className="h-4 w-4" />
          </div>
          <div className="mt-2 space-y-1 text-xs">
            {topItemWinner && (
              <div className="flex items-center justify-between">
                <span className="truncate text-slate-200">
                  ▲ {topItemWinner.item_name}
                </span>
                <span className="font-mono font-bold text-emerald-400">
                  {topItemWinner.adj_place_diff.toFixed(2)}
                </span>
              </div>
            )}
            {topItemLoser && (
              <div className="flex items-center justify-between">
                <span className="truncate text-slate-200">
                  ▼ {topItemLoser.item_name}
                </span>
                <span className="font-mono font-bold text-rose-400">
                  +{topItemLoser.adj_place_diff.toFixed(2)}
                </span>
              </div>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#101726] p-4">
          <div className="flex items-center justify-between text-xs text-cyan-300">
            <span>✨ 環境生態洗牌</span>
            <Sparkles className="h-4 w-4" />
          </div>
          <div className="mt-2 flex items-baseline gap-4">
            <div>
              <span className="font-mono text-xl font-extrabold text-emerald-300">
                +{data.new_comps.length}
              </span>
              <span className="ml-1 text-xs text-slate-400">新進榜</span>
            </div>
            <div>
              <span className="font-mono text-xl font-extrabold text-slate-400">
                -{data.dropped_comps.length}
              </span>
              <span className="ml-1 text-xs text-slate-400">退場</span>
            </div>
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            共同追蹤陣容：{filteredComps.length} 組
          </div>
        </div>
      </div>

      {/* Recharts 雙向名次升跌柱狀圖 */}
      {chartData.length > 0 && (
        <section className="rounded-2xl border border-slate-800 bg-[#101726] p-5 shadow-lg">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-white">
                版本名次變動幅度一覽（{fromLabel} → {toLabel}）
              </h3>
              <p className="text-xs text-slate-400">
                Y 軸直接顯示真實名次變化 Delta（已反轉座標）：負數綠色向上代表名次進步（▲），正數紅色向下代表名次退步（▼）；柱端數值為新版貝氏平均名次
              </p>
            </div>
          </div>

          <div className="h-[350px] w-full min-w-0">
            {mounted ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={chartData}
                  margin={{ top: 24, right: 20, left: 4, bottom: 78 }}
                >
                  <CartesianGrid
                    stroke="#1e293b"
                    strokeDasharray="3 3"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="name"
                    interval={0}
                    height={86}
                    tickLine={false}
                    tick={(props: {
                      x?: number;
                      y?: number;
                      payload?: { value: string; index: number };
                    }) => {
                      const x = Number(props.x ?? 0);
                      const y = Number(props.y ?? 0);
                      const idx = props.payload?.index ?? 0;
                      const item = chartData[idx];
                      const icon = item?.carryIcon || "";
                      const fullName = item?.fullName || props.payload?.value || "";
                      // 將陣容全名按「羈絆 / 英雄」自然分成兩行，避免相鄰欄位重疊同時完整顯示全名
                      const ampIdx = fullName.indexOf("&");
                      let line1 = fullName;
                      let line2 = "";
                      if (ampIdx > 0) {
                        const beforeAmp = fullName.slice(0, ampIdx).trim();
                        const lastSpace = beforeAmp.lastIndexOf(" ");
                        if (lastSpace > 0) {
                          line1 = beforeAmp.slice(0, lastSpace).trim();
                          line2 = fullName.slice(lastSpace + 1).trim();
                        } else {
                          line1 = beforeAmp;
                          line2 = fullName.slice(ampIdx).trim();
                        }
                      } else if (fullName.includes(" ")) {
                        const sp = fullName.indexOf(" ");
                        line1 = fullName.slice(0, sp).trim();
                        line2 = fullName.slice(sp + 1).trim();
                      }
                      return (
                        <g transform={`translate(${x},${y})`}>
                          {icon && (
                            <image
                              href={icon}
                              x={-13}
                              y={6}
                              width={26}
                              height={26}
                              preserveAspectRatio="xMidYMid slice"
                            />
                          )}
                          <text
                            x={0}
                            y={icon ? 45 : 18}
                            textAnchor="middle"
                            fill="#94a3b8"
                            fontSize={10}
                            fontWeight={600}
                          >
                            <tspan x={0} dy={0}>
                              {line1}
                            </tspan>
                            {line2 && (
                              <tspan x={0} dy={13} fill="#e2e8f0">
                                {line2}
                              </tspan>
                            )}
                          </text>
                        </g>
                      );
                    }}
                  />
                  <YAxis
                    reversed={true}
                    tick={{ fill: "#94a3b8", fontSize: 11 }}
                    tickFormatter={(v) => `${v > 0 ? "+" : ""}${v}`}
                  />
                  <ReferenceLine y={0} stroke="#64748b" strokeWidth={1.5} />
                  <Tooltip
                    cursor={{ fill: "rgba(148, 163, 184, 0.08)" }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const d = payload[0].payload;
                      return (
                        <div className="rounded-xl border border-slate-700 bg-[#0c1322]/95 p-3 text-xs shadow-xl">
                          <div className="font-bold text-white">{d.fullName}</div>
                          <div className="mt-1 font-mono text-slate-300">
                            貝氏名次：{d.fromPlace.toFixed(2)} →{" "}
                            {d.toPlace.toFixed(2)}
                          </div>
                          <div
                            className={`mt-0.5 font-mono font-bold ${
                              d.rawDiff < 0 ? "text-emerald-400" : "text-rose-400"
                            }`}
                          >
                            {d.rawDiff < 0
                              ? `▲ Delta ${d.rawDiff.toFixed(2)}（名次進步）`
                              : `▼ Delta +${d.rawDiff.toFixed(2)}（名次退步）`}
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Bar dataKey="rawDiff" radius={[4, 4, 0, 0]} maxBarSize={42}>
                    <LabelList
                      dataKey="toPlace"
                      content={(props: {
                        x?: number | string;
                        y?: number | string;
                        width?: number | string;
                        height?: number | string;
                        index?: number;
                        value?: number | string;
                      }) => {
                        const x = Number(props.x ?? 0);
                        const y = Number(props.y ?? 0);
                        const w = Number(props.width ?? 0);
                        const h = Number(props.height ?? 0);
                        const idx = props.index ?? 0;
                        const entry = chartData[idx];
                        if (!entry) return null;
                        const isImproved = entry.rawDiff <= 0;
                        // 在 reversed Y 軸中，進步柱向上延伸 (y 在頂端)，退步柱向下延伸 (y+h 在底端)
                        const topY = Math.min(y, y + h);
                        const bottomY = Math.max(y, y + h);
                        const labelY = isImproved ? topY - 7 : bottomY + 14;
                        const isTopTier = entry.toPlace <= 4.35;
                        return (
                          <text
                            x={x + w / 2}
                            y={labelY}
                            textAnchor="middle"
                            fill={isTopTier ? "#67e8f9" : "#cbd5e1"}
                            fontSize={11}
                            fontWeight={700}
                            fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                          >
                            {entry.toPlace.toFixed(2)}名
                          </text>
                        );
                      }}
                    />
                    {chartData.map((entry, i) => (
                      <Cell
                        key={`cell-${i}`}
                        fill={entry.rawDiff <= 0 ? "#10b981" : "#f43f5e"}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-slate-500">
                載入圖表中...
              </div>
            )}
          </div>
        </section>
      )}

      {/* 三大子分頁切換 */}
      <section className="overflow-hidden rounded-2xl border border-slate-800 bg-[#101726] shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-5 py-3.5">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setSubTab("comps")}
              data-testid="compare-subtab-comps"
              className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                subTab === "comps"
                  ? "bg-cyan-500 text-slate-950"
                  : "bg-slate-800 text-slate-300 hover:text-white"
              }`}
            >
              📊 陣容雙版本對比 & 公告歸因 ({filteredComps.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab("items")}
              data-testid="compare-subtab-items"
              className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                subTab === "items"
                  ? "bg-amber-500 text-slate-950"
                  : "bg-slate-800 text-slate-300 hover:text-white"
              }`}
            >
              🏺 裝備版本升跌對比 ({filteredItems.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab("notes")}
              data-testid="compare-subtab-notes"
              className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                subTab === "notes"
                  ? "bg-indigo-500 text-white"
                  : "bg-slate-800 text-slate-300 hover:text-white"
              }`}
            >
              📜 Patch {data.patch_notes?.patch || ""} 更新公告重點 (
              {data.patch_notes?.changes.length || 0})
            </button>
          </div>

          {subTab === "items" && (
            <select
              value={itemCat}
              onChange={(e) =>
                setItemCat(e.target.value as "all" | ItemCategory)
              }
              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white focus:outline-none"
            >
              <option value="all">全部裝備類型</option>
              <option value="artifact">🏺 奧恩神器</option>
              <option value="craftable">⚔️ 標準合成裝</option>
              <option value="emblem">👑 轉職紋章</option>
              <option value="radiant">🌟 光明聖光裝</option>
              <option value="support">🛡️ 輔助裝</option>
            </select>
          )}
        </div>

        {/* 子分頁 1：陣容雙版本對比與自動公告歸因 */}
        {subTab === "comps" && (
          <div className="space-y-6 p-5">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 bg-[#0c1220] text-slate-400">
                    <th className="px-3.5 py-3">陣容名稱</th>
                    <th className="px-3.5 py-3 text-right">貝氏名次變化</th>
                    <th className="px-3.5 py-3 text-center">名次升跌</th>
                    <th className="px-3.5 py-3 text-right">前四率變化</th>
                    <th className="px-3.5 py-3 text-right">吃雞率變化</th>
                    <th className="px-3.5 py-3 text-right">場數熱度</th>
                    <th className="px-3.5 py-3">
                      🔍 版本公告自動歸因（滑鼠移上標籤睇具體數值改動）
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {filteredComps.map((c) => (
                    <tr
                      key={c.comp_id}
                      data-testid="compare-comp-row"
                      className="transition hover:bg-slate-800/40"
                    >
                      <td className="px-3.5 py-3">
                        <div className="font-bold text-white">{c.comp_name}</div>
                        <div className="mt-0.5 text-[11px] text-slate-400">
                          {c.core_champions.slice(0, 5).join(" · ")}
                        </div>
                      </td>

                      <td className="px-3.5 py-3 text-right font-mono">
                        <span className="text-slate-400">
                          {c.from_adj_place.toFixed(2)}
                        </span>
                        <span className="mx-1 text-slate-600">→</span>
                        <span className="font-bold text-white">
                          {c.to_adj_place.toFixed(2)}
                        </span>
                      </td>

                      <td className="px-3.5 py-3 text-center font-mono font-bold">
                        {c.adj_place_diff <= -0.02 ? (
                          <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-emerald-300">
                            ▲ {c.adj_place_diff.toFixed(2)}
                          </span>
                        ) : c.adj_place_diff >= 0.02 ? (
                          <span className="rounded bg-rose-500/20 px-2 py-0.5 text-rose-300">
                            ▼ +{c.adj_place_diff.toFixed(2)}
                          </span>
                        ) : (
                          <span className="text-slate-400">持平</span>
                        )}
                      </td>

                      <td className="px-3.5 py-3 text-right font-mono">
                        <span className="text-sky-300">
                          {c.to_top4_rate.toFixed(1)}%
                        </span>
                        <span
                          className={`ml-1 text-[11px] ${
                            c.top4_diff > 0
                              ? "text-emerald-400"
                              : c.top4_diff < 0
                              ? "text-rose-400"
                              : "text-slate-500"
                          }`}
                        >
                          ({c.top4_diff > 0 ? "+" : ""}
                          {c.top4_diff.toFixed(1)}%)
                        </span>
                      </td>

                      <td className="px-3.5 py-3 text-right font-mono">
                        <span className="text-amber-300">
                          {c.to_win_rate.toFixed(1)}%
                        </span>
                        <span
                          className={`ml-1 text-[11px] ${
                            c.win_diff > 0
                              ? "text-emerald-400"
                              : c.win_diff < 0
                              ? "text-rose-400"
                              : "text-slate-500"
                          }`}
                        >
                          ({c.win_diff > 0 ? "+" : ""}
                          {c.win_diff.toFixed(1)}%)
                        </span>
                      </td>

                      <td className="px-3.5 py-3 text-right font-mono text-slate-300">
                        <div>{c.to_play_count.toLocaleString()}</div>
                        <div
                          className={`text-[10px] ${
                            c.play_count_diff > 0
                              ? "text-cyan-400"
                              : "text-slate-500"
                          }`}
                        >
                          {c.play_count_diff > 0 ? "+" : ""}
                          {c.play_count_diff.toLocaleString()}
                        </div>
                      </td>

                      <td className="px-3.5 py-3">
                        {c.matched_notes.length > 0 ? (
                          <div className="space-y-1.5">
                            <div className="flex flex-wrap gap-1">
                              {c.matched_notes.slice(0, 5).map((note) => (
                                <NoteBadge key={note.id} note={note} />
                              ))}
                            </div>
                            <div className="text-[11px] leading-snug text-slate-400">
                              {c.matched_notes[0].summary}
                            </div>
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800/70 px-2 py-0.5 text-[11px] text-slate-400">
                            <Globe className="h-3 w-3 text-cyan-400" />
                            <span>
                              環境間接效應（公告未直接改動，受版本節奏或天敵削弱影響）
                            </span>
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* 新版本崛起 vs 退場陣容 */}
            {(data.new_comps.length > 0 || data.dropped_comps.length > 0) && (
              <div className="grid grid-cols-1 gap-4 border-t border-slate-800 pt-5 md:grid-cols-2">
                <div className="rounded-xl border border-emerald-500/25 bg-emerald-950/10 p-4">
                  <h4 className="mb-2.5 text-xs font-bold text-emerald-300">
                    ✨ 新版本新進榜陣容（{data.new_comps.length} 組）
                  </h4>
                  <div className="flex flex-wrap gap-1.5">
                    {data.new_comps.slice(0, 12).map((nc) => (
                      <span
                        key={nc.comp_id}
                        className="rounded-lg border border-emerald-500/30 bg-[#0b1220] px-2.5 py-1 text-xs text-slate-200"
                      >
                        {nc.comp_name}{" "}
                        <strong className="font-mono text-emerald-300">
                          {nc.adj_avg_place.toFixed(2)}
                        </strong>
                      </span>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-4">
                  <h4 className="mb-2.5 text-xs font-bold text-slate-300">
                    👻 舊版有、新版樣本跌出榜外（{data.dropped_comps.length} 組）
                  </h4>
                  <div className="flex flex-wrap gap-1.5">
                    {data.dropped_comps.slice(0, 12).map((dc) => (
                      <span
                        key={dc.comp_id}
                        className="rounded-lg border border-slate-700/80 bg-[#0b1220] px-2.5 py-1 text-xs text-slate-400"
                      >
                        {dc.comp_name} ({dc.play_count.toLocaleString()} 場)
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* 子分頁 2：裝備雙版本升跌 */}
        {subTab === "items" && (
          <div className="overflow-x-auto p-5">
            <table className="w-full min-w-[860px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-[#0c1220] text-slate-400">
                  <th className="px-3.5 py-3">裝備名稱</th>
                  <th className="px-3.5 py-3 text-right">貝氏名次變化</th>
                  <th className="px-3.5 py-3 text-center">名次升跌</th>
                  <th className="px-3.5 py-3 text-right">前四率變化</th>
                  <th className="px-3.5 py-3 text-right">吃雞率變化</th>
                  <th className="px-3.5 py-3">關聯主 C / 公告歸因</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filteredItems.map((it) => (
                  <tr
                    key={it.item_id}
                    className="transition hover:bg-slate-800/40"
                  >
                    <td className="px-3.5 py-2.5">
                      <div className="flex items-center gap-2.5">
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
                    <td className="px-3.5 py-2.5 text-right font-mono">
                      <span className="text-slate-400">
                        {it.from_adj_place.toFixed(2)}
                      </span>
                      <span className="mx-1 text-slate-600">→</span>
                      <span className="font-bold text-white">
                        {it.to_adj_place.toFixed(2)}
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5 text-center font-mono font-bold">
                      {it.adj_place_diff <= -0.04 ? (
                        <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-emerald-300">
                          ▲ {it.adj_place_diff.toFixed(2)}
                        </span>
                      ) : it.adj_place_diff >= 0.04 ? (
                        <span className="rounded bg-rose-500/20 px-2 py-0.5 text-rose-300">
                          ▼ +{it.adj_place_diff.toFixed(2)}
                        </span>
                      ) : (
                        <span className="text-slate-400">持平</span>
                      )}
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono text-sky-300">
                      {it.to_top4_rate.toFixed(1)}% ({it.top4_diff > 0 ? "+" : ""}
                      {it.top4_diff.toFixed(1)}%)
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono text-amber-300">
                      {it.to_win_rate.toFixed(1)}% ({it.win_diff > 0 ? "+" : ""}
                      {it.win_diff.toFixed(1)}%)
                    </td>
                    <td className="px-3.5 py-2.5">
                      {it.matched_notes.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {it.matched_notes.slice(0, 3).map((n) => (
                            <NoteBadge key={n.id} note={n} />
                          ))}
                        </div>
                      ) : (
                        <span className="text-slate-500">
                          {it.top_users
                            .slice(0, 3)
                            .map((u) => u.unit_name)
                            .join(" / ") || "全環境通用"}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* 子分頁 3：版本更新公告完整結構化清單 */}
        {subTab === "notes" && (
          <div className="space-y-4 p-5">
            {!data.patch_notes ? (
              <div className="py-10 text-center text-xs text-slate-400">
                尚未收錄 Patch {data.to_snapshot?.patch} 的結構化更新公告。可執行{" "}
                <code className="rounded bg-slate-800 px-1.5 py-0.5">
                  python scripts/fetch_patch_notes.py --patch {data.to_snapshot?.patch}
                </code>{" "}
                建立。
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {/* 增強 Buffs */}
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/15 p-4">
                  <h4 className="mb-3 text-sm font-bold text-emerald-300">
                    🟢 英雄與羈絆增強 (Buffs)
                  </h4>
                  <div className="space-y-2.5 text-xs">
                    {data.patch_notes.changes
                      .filter((c) => c.direction === "buff")
                      .map((c) => (
                        <div
                          key={c.id}
                          className="rounded-lg border border-emerald-500/20 bg-[#0b1220] p-2.5"
                        >
                          <div className="font-bold text-white">
                            {c.target_name}
                          </div>
                          <p className="mt-0.5 text-slate-300">{c.summary}</p>
                        </div>
                      ))}
                  </div>
                </div>

                {/* 削弱 Nerfs & 系統調整 */}
                <div className="space-y-4">
                  <div className="rounded-xl border border-rose-500/30 bg-rose-950/15 p-4">
                    <h4 className="mb-3 text-sm font-bold text-rose-300">
                      🔴 英雄削弱與熱修 (Nerfs)
                    </h4>
                    <div className="space-y-2.5 text-xs">
                      {data.patch_notes.changes
                        .filter((c) => c.direction === "nerf")
                        .map((c) => (
                          <div
                            key={c.id}
                            className="rounded-lg border border-rose-500/20 bg-[#0b1220] p-2.5"
                          >
                            <div className="font-bold text-white">
                              {c.target_name}
                            </div>
                            <p className="mt-0.5 text-slate-300">{c.summary}</p>
                          </div>
                        ))}
                    </div>
                  </div>

                  <div className="rounded-xl border border-amber-500/30 bg-amber-950/15 p-4">
                    <h4 className="mb-3 text-sm font-bold text-amber-300">
                      🟡 機制調整與間接影響 (Adjustments)
                    </h4>
                    <div className="space-y-2.5 text-xs">
                      {data.patch_notes.changes
                        .filter((c) => c.direction === "adjust")
                        .map((c) => (
                          <div
                            key={c.id}
                            className="rounded-lg border border-amber-500/20 bg-[#0b1220] p-2.5"
                          >
                            <div className="font-bold text-white">
                              {c.target_name}
                            </div>
                            <p className="mt-0.5 text-slate-300">{c.summary}</p>
                          </div>
                        ))}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
