import fs from "fs";
import path from "path";
import {
  ExplorerFilterInput,
  ExplorerItemResult,
  ExplorerQueryResponse,
  ExplorerTraitResult,
  ExplorerUnitResult,
  ItemCategory,
} from "@/types/meta";

const I18N_PATH = path.join(process.cwd(), "data", "raw", "i18n_lookup.json");
const ITEM_ICON_BASE = "https://ap.tft.tools/img/items_s14";
const UNIT_ICON_BASE = "https://ap.tft.tools/img/s99/face";
const EXPLORER_BAYESIAN_M = 100.0;

interface I18nCache {
  patch_id?: number;
  units_tc?: Record<string, string>;
  traits_tc?: Record<string, string>;
  items_tc?: Record<string, string>;
  units_en?: Record<string, string>;
  items_en?: Record<string, string>;
}

let cachedI18n: I18nCache | null = null;

function loadI18nCache(): I18nCache {
  if (cachedI18n) return cachedI18n;
  if (!fs.existsSync(I18N_PATH)) return {};
  try {
    cachedI18n = JSON.parse(fs.readFileSync(I18N_PATH, "utf-8")) as I18nCache;
    return cachedI18n;
  } catch {
    return {};
  }
}

function cleanInternalId(rawId: string): string {
  let cleaned = String(rawId)
    .replace(/^(DA_|TFT\d+_|\d+_)/, "")
    .replace(/^(Artifact_|Radiant_|Support_|Component_)/, "")
    .replace(/\d+(_Indie|_UniqueTrait|_SuperstarTrait|_RisingStarTrait)?$/, "");
  cleaned = cleaned.replace(/_UniqueTrait/g, "").replace(/_/g, " ").trim();
  return cleaned || String(rawId);
}

function classifyItemCategory(
  itemId: string,
  itemNameTc = "",
  itemNameEn = ""
): ItemCategory | "component" {
  const iid = itemId.toLowerCase();
  const en = itemNameEn.toLowerCase();
  const tc = itemNameTc;

  if (iid.includes("component_")) return "component";
  if (
    iid.includes("emblem") ||
    iid.includes("tactician") ||
    tc.includes("徽章") ||
    tc.includes("紋章") ||
    tc.includes("冠冕") ||
    (tc.includes("披風") && tc.includes("戰術家"))
  ) {
    return "emblem";
  }
  if (iid.includes("artifact") || iid.includes("ornn")) return "artifact";
  if (
    iid.includes("radiant") ||
    tc.includes("聖光") ||
    tc.includes("光明") ||
    en.includes("radiant")
  ) {
    return "radiant";
  }
  const supportMarkers = [
    "aegis",
    "chalice",
    "zekes",
    "locket",
    "zephyr",
    "shroud",
    "randuin",
    "banshee",
    "virtue",
    "moonstone",
    "spite",
    "eternalflame",
    "knightsvow",
    "unstabletreasure",
    "needlesslybiggem",
    "obsidian",
  ];
  if (iid.includes("support") || supportMarkers.some((m) => iid.includes(m))) {
    return "support";
  }
  return "craftable";
}

function getItemIconUrl(itemId: string): string {
  return `${ITEM_ICON_BASE}/${itemId}.png?w=36`;
}

function getUnitIconUrl(unitId: string): string {
  return `${UNIT_ICON_BASE}/${unitId.toLowerCase()}.jpg?w=40`;
}

function getTraitIconUrl(traitId: string): string {
  return `https://ap.tft.tools/static/trait-icons/${traitId.toLowerCase()}_w.svg`;
}

function roundTo(val: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

function buildFilterSegment(f: ExplorerFilterInput): string {
  const ftype = String(f.type || "unit");
  const fid = String(f.id || "").trim();
  const excludePrefix = f.exclude ? "!" : "";

  if (!fid) {
    throw new Error("過濾條件缺少有效 ID");
  }

  if (ftype === "unit") {
    const star = Number.isFinite(Number(f.star)) ? Math.trunc(Number(f.star)) : 0;
    return `${excludePrefix}u-${fid}-${star}`;
  }
  if (ftype === "item") {
    const uid = String(f.unit_id || "").trim();
    if (!uid) {
      throw new Error("選擇裝備條件時，請一併指定攜帶該裝備的目標英雄");
    }
    return `${excludePrefix}i-${fid}-${uid}-0`;
  }
  if (ftype === "trait") {
    const tier = Math.max(1, Number.isFinite(Number(f.tier)) ? Math.trunc(Number(f.tier)) : 1);
    return `${excludePrefix}t-${fid}-${tier}`;
  }
  throw new Error(`不支援的過濾條件類型：${ftype}`);
}

export function needsPatreonForExplorer(
  filters: ExplorerFilterInput[],
  rankGroup: number
): boolean {
  const hasExclusion = filters.some((f) => Boolean(f.exclude));
  return filters.length > 3 || hasExclusion || (rankGroup !== 0 && rankGroup !== 1);
}

interface RawStatObj {
  count?: number;
  place?: number;
  top4?: number;
  won?: number;
  delta?: number | null;
}

interface RawExplorerPayload {
  base?: RawStatObj;
  items?: unknown[];
  units?: unknown[];
  traits?: unknown[];
}

function formatExplorerPayload(
  rawData: RawExplorerPayload,
  i18n: I18nCache,
  selectedUnitIds: string[],
  minGames: number
): ExplorerQueryResponse {
  const unitsTc = i18n.units_tc || {};
  const traitsTc = i18n.traits_tc || {};
  const itemsTc = i18n.items_tc || {};
  const unitsEn = i18n.units_en || {};
  const itemsEn = i18n.items_en || {};

  const baseObj = rawData.base || {};
  const baseCount = Math.trunc(Number(baseObj.count || 0));
  if (baseCount <= 0) {
    return {
      ok: true,
      base: { play_count: 0, avg_place: 0, top4_rate: 0, win_rate: 0 },
      items: [],
      units: [],
      traits: [],
    };
  }

  const baseAvg = Number(baseObj.place || 0) / baseCount;
  const baseTop4 = (Number(baseObj.top4 || 0) / baseCount) * 100.0;
  const baseWin = (Number(baseObj.won || 0) / baseCount) * 100.0;
  const selectedUnitSet = new Set(selectedUnitIds);

  // 1. Items
  const formattedItems: ExplorerItemResult[] = [];
  for (const entry of rawData.items || []) {
    if (!Array.isArray(entry) || entry.length < 3) continue;
    const uid = String(entry[0]);
    const iid = String(entry[1]);
    const st = (entry[2] || {}) as RawStatObj;
    const cnt = Math.trunc(Number(st.count || 0));
    if (cnt < minGames) continue;

    const avgP = Number(st.place || 0) / cnt;
    const top4R = (Number(st.top4 || 0) / cnt) * 100.0;
    const winR = (Number(st.won || 0) / cnt) * 100.0;
    const rawDelta =
      st.delta !== undefined && st.delta !== null ? Number(st.delta) : avgP - baseAvg;

    const adjP = (cnt * avgP + EXPLORER_BAYESIAN_M * baseAvg) / (cnt + EXPLORER_BAYESIAN_M);
    const adjD = (cnt / (cnt + EXPLORER_BAYESIAN_M)) * rawDelta;

    const iTc = itemsTc[iid] || itemsEn[iid] || cleanInternalId(iid);
    const iEn = itemsEn[iid] || cleanInternalId(iid);
    const cat = classifyItemCategory(iid, iTc, iEn);
    if (cat === "component") continue;

    formattedItems.push({
      unit_id: uid,
      unit_name: unitsTc[uid] || unitsEn[uid] || cleanInternalId(uid),
      unit_icon: getUnitIconUrl(uid),
      is_focus_unit: selectedUnitSet.has(uid),
      item_id: iid,
      item_name: iTc,
      item_name_en: iEn,
      item_category: cat,
      item_icon: getItemIconUrl(iid),
      play_count: cnt,
      play_rate: roundTo((cnt / baseCount) * 100.0, 2),
      avg_place: roundTo(avgP, 2),
      adj_avg_place: roundTo(adjP, 2),
      top4_rate: roundTo(top4R, 1),
      win_rate: roundTo(winR, 1),
      delta: roundTo(rawDelta, 2),
      adj_delta: roundTo(adjD, 2),
    });
  }

  formattedItems.sort((a, b) => {
    if (a.is_focus_unit !== b.is_focus_unit) return a.is_focus_unit ? -1 : 1;
    if (a.adj_delta !== b.adj_delta) return a.adj_delta - b.adj_delta;
    return a.adj_avg_place - b.adj_avg_place;
  });

  // 2. Synergy Units
  const formattedUnits: ExplorerUnitResult[] = [];
  for (const entry of rawData.units || []) {
    if (!Array.isArray(entry) || entry.length < 2) continue;
    const uid = String(entry[0]);
    const st = (entry[1] || {}) as RawStatObj;
    const cnt = Math.trunc(Number(st.count || 0));
    if (cnt < minGames || selectedUnitSet.has(uid)) continue;

    const avgP = Number(st.place || 0) / cnt;
    const rawDelta =
      st.delta !== undefined && st.delta !== null ? Number(st.delta) : avgP - baseAvg;
    const adjP = (cnt * avgP + EXPLORER_BAYESIAN_M * baseAvg) / (cnt + EXPLORER_BAYESIAN_M);
    const adjD = (cnt / (cnt + EXPLORER_BAYESIAN_M)) * rawDelta;

    formattedUnits.push({
      unit_id: uid,
      unit_name: unitsTc[uid] || unitsEn[uid] || cleanInternalId(uid),
      unit_icon: getUnitIconUrl(uid),
      play_count: cnt,
      play_rate: roundTo((cnt / baseCount) * 100.0, 1),
      avg_place: roundTo(avgP, 2),
      adj_avg_place: roundTo(adjP, 2),
      top4_rate: roundTo((Number(st.top4 || 0) / cnt) * 100.0, 1),
      win_rate: roundTo((Number(st.won || 0) / cnt) * 100.0, 1),
      delta: roundTo(rawDelta, 2),
      adj_delta: roundTo(adjD, 2),
    });
  }
  formattedUnits.sort((a, b) => a.adj_delta - b.adj_delta);

  // 3. Synergy Traits
  const formattedTraits: ExplorerTraitResult[] = [];
  for (const entry of rawData.traits || []) {
    if (!Array.isArray(entry)) continue;
    let baseTid = "";
    let tidRaw = "";
    let tierNum = 1;
    let tierSuffix = "";
    let st: RawStatObj | null = null;

    if (entry.length >= 3 && entry[2] && typeof entry[2] === "object") {
      baseTid = String(entry[0]);
      const tierVal = entry[1];
      tierNum = Math.max(1, Number(tierVal) || 1);
      tidRaw = `${baseTid}-${tierVal}`;
      tierSuffix = ` (${tierVal} 階)`;
      st = entry[2] as RawStatObj;
    } else if (entry.length >= 2 && entry[1] && typeof entry[1] === "object") {
      tidRaw = String(entry[0]);
      st = entry[1] as RawStatObj;
      const lastDash = tidRaw.lastIndexOf("-");
      if (lastDash > 0 && /^\d+$/.test(tidRaw.slice(lastDash + 1))) {
        baseTid = tidRaw.slice(0, lastDash);
        tierNum = Math.max(1, Number(tidRaw.slice(lastDash + 1)) || 1);
        tierSuffix = ` (${tierNum} 階)`;
      } else {
        baseTid = tidRaw;
      }
    } else {
      continue;
    }

    const cnt = Math.trunc(Number(st.count || 0));
    if (cnt < minGames) continue;

    const tName = (traitsTc[baseTid] || cleanInternalId(baseTid)) + tierSuffix;
    const avgP = Number(st.place || 0) / cnt;
    const rawDelta =
      st.delta !== undefined && st.delta !== null ? Number(st.delta) : avgP - baseAvg;
    const adjP = (cnt * avgP + EXPLORER_BAYESIAN_M * baseAvg) / (cnt + EXPLORER_BAYESIAN_M);
    const adjD = (cnt / (cnt + EXPLORER_BAYESIAN_M)) * rawDelta;

    formattedTraits.push({
      trait_id: tidRaw,
      base_trait_id: baseTid,
      tier: tierNum,
      trait_name: tName,
      trait_icon: getTraitIconUrl(baseTid),
      play_count: cnt,
      play_rate: roundTo((cnt / baseCount) * 100.0, 1),
      avg_place: roundTo(avgP, 2),
      adj_avg_place: roundTo(adjP, 2),
      top4_rate: roundTo((Number(st.top4 || 0) / cnt) * 100.0, 1),
      win_rate: roundTo((Number(st.won || 0) / cnt) * 100.0, 1),
      delta: roundTo(rawDelta, 2),
      adj_delta: roundTo(adjD, 2),
    });
  }
  formattedTraits.sort((a, b) => a.adj_delta - b.adj_delta);

  return {
    ok: true,
    base: {
      play_count: baseCount,
      avg_place: roundTo(baseAvg, 2),
      top4_rate: roundTo(baseTop4, 1),
      win_rate: roundTo(baseWin, 1),
    },
    items: formattedItems.slice(0, 180),
    units: formattedUnits.slice(0, 60),
    traits: formattedTraits.slice(0, 50),
  };
}

export async function runExplorerQueryDirect(params: {
  filters: ExplorerFilterInput[];
  rankGroup?: number;
  patchId?: number;
  minGames?: number;
}): Promise<ExplorerQueryResponse> {
  const filters = params.filters || [];
  if (filters.length === 0) {
    throw new Error("請至少選擇 1 個查詢條件（例如目標英雄）");
  }

  const i18n = loadI18nCache();
  const rankGroup = Number.isFinite(Number(params.rankGroup))
    ? Math.trunc(Number(params.rankGroup))
    : 1;
  const resolvedPatchId = Number(params.patchId || i18n.patch_id || 16250);
  const minGames = Number.isFinite(Number(params.minGames))
    ? Math.max(1, Math.trunc(Number(params.minGames)))
    : 30;

  const segments = filters.map(buildFilterSegment);
  const selectedUnits = Array.from(
    new Set([
      ...filters
        .filter((f) => f.type === "unit" && !f.exclude && f.id)
        .map((f) => String(f.id)),
      ...filters
        .filter((f) => f.type === "item" && f.unit_id)
        .map((f) => String(f.unit_id)),
    ])
  );

  const filterPath = segments.join("/");
  const endpointUrl = `https://d3.tft.tools/explorer-data/${resolvedPatchId}/${rankGroup}/${filterPath}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 18_000);
  try {
    const resp = await fetch(endpointUrl, {
      method: "GET",
      headers: {
        Origin: "https://tactics.tools",
        Referer: "https://tactics.tools/tc/explorer",
      },
      cache: "no-store",
      signal: controller.signal,
    });

    if (!resp.ok) {
      return {
        ok: false,
        error: `該條件組合目前樣本數過少或尚無統計資料 (HTTP ${resp.status})。建議先確保第一個條件為目標英雄，或減少極端冷門組合條件。`,
      };
    }

    const rawJson = (await resp.json()) as RawExplorerPayload;
    const result = formatExplorerPayload(rawJson, i18n, selectedUnits, minGames);
    result.endpoint_used = endpointUrl;
    result.patreon_active = false;
    return result;
  } finally {
    clearTimeout(timer);
  }
}
