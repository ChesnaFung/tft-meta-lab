"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Search, X } from "lucide-react";
import { ExplorerCatalogOption } from "@/types/meta";

interface SearchableSelectProps {
  kind: "unit" | "item" | "trait";
  options: ExplorerCatalogOption[];
  value: string;
  onChange: (newId: string) => void;
  placeholder?: string;
  testId?: string;
}

const COST_STYLES: Record<
  number,
  { ring: string; badge: string; label: string }
> = {
  1: {
    ring: "ring-slate-400/70",
    badge: "bg-slate-700/80 text-slate-200 border-slate-500/50",
    label: "1費",
  },
  2: {
    ring: "ring-emerald-400/85",
    badge: "bg-emerald-500/20 text-emerald-300 border-emerald-500/40",
    label: "2費",
  },
  3: {
    ring: "ring-sky-400/85",
    badge: "bg-sky-500/20 text-sky-300 border-sky-500/40",
    label: "3費",
  },
  4: {
    ring: "ring-purple-400/90",
    badge: "bg-purple-500/20 text-purple-300 border-purple-500/40",
    label: "4費",
  },
  5: {
    ring: "ring-amber-400/95",
    badge: "bg-amber-500/20 text-amber-300 border-amber-500/50",
    label: "5費",
  },
};

const ITEM_CAT_META: Record<string, { label: string; cls: string }> = {
  craftable: {
    label: "合成裝",
    cls: "bg-slate-800 text-slate-300 border-slate-700",
  },
  artifact: {
    label: "神器",
    cls: "bg-amber-500/20 text-amber-300 border-amber-500/40",
  },
  radiant: {
    label: "聖光",
    cls: "bg-yellow-400/20 text-yellow-200 border-yellow-400/40",
  },
  emblem: {
    label: "紋章",
    cls: "bg-purple-500/20 text-purple-300 border-purple-500/40",
  },
  support: {
    label: "輔助",
    cls: "bg-teal-500/20 text-teal-300 border-teal-500/40",
  },
};

export default function SearchableSelect({
  kind,
  options,
  value,
  onChange,
  placeholder = "請選擇...",
  testId,
}: SearchableSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [costFilter, setCostFilter] = useState<number>(0);
  const [itemCatFilter, setItemCatFilter] = useState<string>("all");
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const selectedOption = useMemo(
    () => options.find((o) => o.id === value) || null,
    [options, value]
  );

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    window.addEventListener("keydown", handleKey);
    setTimeout(() => inputRef.current?.focus(), 30);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return options.filter((opt) => {
      if (kind === "unit" && costFilter > 0 && opt.cost !== costFilter) {
        return false;
      }
      if (
        kind === "item" &&
        itemCatFilter !== "all" &&
        opt.category !== itemCatFilter
      ) {
        return false;
      }
      if (!q) return true;
      const traitsStr = (opt.traits || []).join(" ").toLowerCase();
      const costStr = opt.cost ? `${opt.cost}費 ${opt.cost}` : "";
      const catStr = opt.category ? ITEM_CAT_META[opt.category]?.label || "" : "";
      return (
        opt.name.toLowerCase().includes(q) ||
        opt.name_en.toLowerCase().includes(q) ||
        traitsStr.includes(q) ||
        costStr.includes(q) ||
        catStr.toLowerCase().includes(q)
      );
    });
  }, [options, query, kind, costFilter, itemCatFilter]);

  const selCostStyle =
    selectedOption?.cost && COST_STYLES[selectedOption.cost]
      ? COST_STYLES[selectedOption.cost]
      : null;

  return (
    <div ref={containerRef} className="relative inline-block min-w-[210px]">
      {/* 觸發按鈕（顯示縮圖 + 繁中名稱 + 費用/分類徽章，不再顯示原始 ID） */}
      <button
        type="button"
        data-testid={testId}
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full items-center justify-between gap-2 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-left text-xs text-white transition hover:border-cyan-500/60 focus:border-cyan-500 focus:outline-none"
      >
        <div className="flex min-w-0 items-center gap-2">
          {selectedOption?.icon && (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={selectedOption.icon}
              alt={selectedOption.name}
              className={`h-6 w-6 shrink-0 rounded-md object-cover ${
                kind === "unit" && selCostStyle
                  ? `ring-2 ${selCostStyle.ring}`
                  : kind === "trait"
                  ? "bg-slate-800 p-0.5 ring-1 ring-slate-700"
                  : "ring-1 ring-slate-700"
              }`}
            />
          )}
          <span className="truncate font-semibold text-white">
            {selectedOption ? selectedOption.name : placeholder}
          </span>
          {kind === "unit" && selCostStyle && (
            <span
              className={`shrink-0 rounded border px-1 py-0.2 text-[10px] font-bold ${selCostStyle.badge}`}
            >
              {selCostStyle.label}
            </span>
          )}
          {kind === "item" &&
            selectedOption?.category &&
            ITEM_CAT_META[selectedOption.category] && (
              <span
                className={`shrink-0 rounded border px-1 py-0.2 text-[10px] ${
                  ITEM_CAT_META[selectedOption.category].cls
                }`}
              >
                {ITEM_CAT_META[selectedOption.category].label}
              </span>
            )}
        </div>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition ${
            open ? "rotate-180 text-cyan-400" : ""
          }`}
        />
      </button>

      {/* 彈出搜尋視覺化選單 */}
      {open && (
        <div
          className="absolute left-0 top-full z-50 mt-1.5 w-80 overflow-hidden rounded-xl border border-slate-700 bg-[#0d1424] shadow-2xl ring-1 ring-black/40"
          data-testid={testId ? `${testId}-popover` : undefined}
        >
          {/* 頂部即時搜尋框 */}
          <div className="border-b border-slate-800 bg-[#10182b] p-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  kind === "unit"
                    ? "搜英雄名、英文或羈絆（如：賈克斯、保鑣）..."
                    : kind === "item"
                    ? "搜裝備名、英文或神器..."
                    : "搜羈絆名稱或英文..."
                }
                className="w-full rounded-lg border border-slate-700 bg-[#090e1a] py-1.5 pl-8 pr-7 text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="absolute right-2 top-2 text-slate-400 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* 英雄費用快篩列 */}
            {kind === "unit" && (
              <div className="mt-2 flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setCostFilter(0)}
                  className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition ${
                    costFilter === 0
                      ? "bg-cyan-500 text-slate-950"
                      : "bg-slate-800 text-slate-400 hover:text-white"
                  }`}
                >
                  全部
                </button>
                {[1, 2, 3, 4, 5].map((c) => {
                  const st = COST_STYLES[c];
                  const active = costFilter === c;
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setCostFilter(active ? 0 : c)}
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-bold transition ${
                        active
                          ? st.badge + " ring-1 ring-white/40"
                          : "border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      {c}費
                    </button>
                  );
                })}
              </div>
            )}

            {/* 裝備類別快篩列 */}
            {kind === "item" && (
              <div className="mt-2 flex flex-wrap items-center gap-1">
                {[
                  { k: "all", l: "全部" },
                  { k: "craftable", l: "⚔️ 合成" },
                  { k: "artifact", l: "🏺 神器" },
                  { k: "radiant", l: "🌟 聖光" },
                  { k: "emblem", l: "👑 紋章" },
                ].map((tab) => (
                  <button
                    key={tab.k}
                    type="button"
                    onClick={() => setItemCatFilter(tab.k)}
                    className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition ${
                      itemCatFilter === tab.k
                        ? "bg-cyan-500 text-slate-950"
                        : "bg-slate-800 text-slate-400 hover:text-white"
                    }`}
                  >
                    {tab.l}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* 選項列表 */}
          <div className="max-h-72 overflow-y-auto p-1.5">
            {filtered.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500">
                找不到符合「{query}」的項目
              </div>
            ) : (
              filtered.map((opt) => {
                const isSelected = opt.id === value;
                const cStyle = opt.cost ? COST_STYLES[opt.cost] : null;
                const iStyle = opt.category ? ITEM_CAT_META[opt.category] : null;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      onChange(opt.id);
                      setOpen(false);
                      setQuery("");
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition ${
                      isSelected
                        ? "bg-cyan-500/20 text-white ring-1 ring-cyan-500/40"
                        : "text-slate-200 hover:bg-slate-800/80"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      {opt.icon && (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={opt.icon}
                          alt={opt.name}
                          className={`h-7 w-7 shrink-0 rounded-md object-cover ${
                            kind === "unit" && cStyle
                              ? `ring-2 ${cStyle.ring}`
                              : kind === "trait"
                              ? "bg-slate-800 p-1 ring-1 ring-slate-700"
                              : "ring-1 ring-slate-700"
                          }`}
                          loading="lazy"
                        />
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate font-bold text-white">
                            {opt.name}
                          </span>
                          {opt.name_en &&
                            opt.name_en !== opt.name &&
                            opt.name_en !== opt.id &&
                            !opt.name_en.startsWith("DA_") &&
                            !opt.name_en.startsWith("TFT") && (
                            <span className="truncate text-[10px] text-slate-500">
                              {opt.name_en}
                            </span>
                          )}
                        </div>
                        {kind === "unit" && opt.traits && opt.traits.length > 0 && (
                          <div className="truncate text-[10px] text-slate-400">
                            {opt.traits.join(" · ")}
                          </div>
                        )}
                      </div>
                    </div>

                    {kind === "unit" && cStyle && (
                      <span
                        className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold ${cStyle.badge}`}
                      >
                        {cStyle.label}
                      </span>
                    )}
                    {kind === "item" && iStyle && (
                      <span
                        className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] ${iStyle.cls}`}
                      >
                        {iStyle.label}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
