import fs from "fs";
import path from "path";
import initSqlJs from "sql.js";
import {
  ChampionPreview,
  ChampionPreviewItem,
  CompPatchDiffRow,
  CompositionStat,
  CompUnitItemStat,
  ExplorerCatalog,
  ExplorerCatalogOption,
  GlobalItemStat,
  ItemCategory,
  ItemPatchDiffRow,
  ItemTopUser,
  MetaApiResponse,
  PatchCompareResponse,
  PatchNoteChange,
  PatchNotesData,
  SnapshotMeta,
} from "@/types/meta";

const DB_PATH = path.join(process.cwd(), "data", "tft_meta.db");
const MOCK_PATH = path.join(process.cwd(), "data", "mock", "mock_snapshots.json");
const I18N_PATH = path.join(process.cwd(), "data", "raw", "i18n_lookup.json");
const PATCH_NOTES_DIR = path.join(process.cwd(), "data", "patch_notes");
const SQL_WASM_PATH = path.join(
  process.cwd(),
  "node_modules",
  "sql.js",
  "dist",
  "sql-wasm.wasm"
);

let sqlJsPromise: ReturnType<typeof initSqlJs> | null = null;

function resolveSqlWasmPath(): string {
  const candidates = [
    SQL_WASM_PATH,
    path.resolve("node_modules", "sql.js", "dist", "sql-wasm.wasm"),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return SQL_WASM_PATH;
}

async function getSqlJs() {
  if (!sqlJsPromise) {
    const wasmPath = resolveSqlWasmPath();
    const wasmBuffer = fs.readFileSync(wasmPath);
    sqlJsPromise = initSqlJs({
      wasmBinary: new Uint8Array(wasmBuffer),
      locateFile: () => wasmPath,
    }).catch((err) => {
      sqlJsPromise = null;
      throw err;
    });
  }
  return sqlJsPromise;
}

function safeParseList(val: unknown): string[] {
  if (Array.isArray(val)) return val.map((x) => String(x));
  if (typeof val === "string" && val.trim()) {
    try {
      const parsed = JSON.parse(val);
      if (Array.isArray(parsed)) return parsed.map((x) => String(x));
    } catch {
      return val
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    }
  }
  return [];
}

function safeParseNumArray(val: unknown): number[] {
  if (Array.isArray(val)) return val.map((x) => Number(x) || 0);
  if (typeof val === "string" && val.trim()) {
    try {
      const parsed = JSON.parse(val);
      if (Array.isArray(parsed)) return parsed.map((x) => Number(x) || 0);
    } catch {
      return [];
    }
  }
  return [];
}

function safeParseTopUsers(val: unknown): ItemTopUser[] {
  if (typeof val === "string" && val.trim()) {
    try {
      const parsed = JSON.parse(val);
      if (Array.isArray(parsed)) return parsed as ItemTopUser[];
    } catch {
      return [];
    }
  }
  return [];
}

function toNullableNumber(val: unknown): number | null {
  if (val === null || val === undefined || val === "") return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

export function loadExplorerCatalog(): ExplorerCatalog {
  const empty: ExplorerCatalog = {
    patch_id: 16243,
    patch: "19.1d",
    units: [],
    traits: [],
    items: [],
  };

  if (!fs.existsSync(I18N_PATH)) return empty;

  try {
    const raw = JSON.parse(fs.readFileSync(I18N_PATH, "utf-8"));
    const unitsTc: Record<string, string> =
      raw.current_set_units_tc && Object.keys(raw.current_set_units_tc).length > 0
        ? raw.current_set_units_tc
        : raw.units_tc || {};
    const traitsTc: Record<string, string> =
      raw.current_set_traits_tc && Object.keys(raw.current_set_traits_tc).length > 0
        ? raw.current_set_traits_tc
        : raw.traits_tc || {};
    const itemsTc: Record<string, string> =
      raw.current_set_items_tc && Object.keys(raw.current_set_items_tc).length > 0
        ? raw.current_set_items_tc
        : raw.items_tc || {};
    const unitsEn: Record<string, string> = {
      ...(raw.units_en || {}),
      ...(raw.current_set_units_en || {}),
    };
    const traitsEn: Record<string, string> = {
      ...(raw.traits_en || {}),
      ...(raw.current_set_traits_en || {}),
    };
    const itemsEn: Record<string, string> = {
      ...(raw.items_en || {}),
      ...(raw.current_set_items_en || {}),
    };
    const unitCosts: Record<string, number> = raw.unit_costs || {};
    const unitTraits: Record<string, string[]> = raw.unit_traits || {};

    const classifyCat = (iid: string, tc: string, en: string): string => {
      const low = iid.toLowerCase();
      if (low.includes("emblem") || low.includes("tactician") || tc.includes("徽章") || tc.includes("紋章")) {
        return "emblem";
      }
      if (low.includes("artifact") || low.includes("ornn")) return "artifact";
      if (low.includes("radiant") || tc.includes("聖光") || en.toLowerCase().includes("radiant")) {
        return "radiant";
      }
      if (
        low.includes("support") ||
        ["aegis", "chalice", "zekes", "locket", "zephyr", "shroud", "randuin", "banshee", "virtue", "moonstone", "spite", "knightsvow"].some(
          (m) => low.includes(m)
        )
      ) {
        return "support";
      }
      return "craftable";
    };

    const catOrder: Record<string, number> = {
      craftable: 1,
      artifact: 2,
      radiant: 3,
      emblem: 4,
      support: 5,
    };

    const units: ExplorerCatalogOption[] = Object.entries(unitsTc)
      .filter(([id]) => {
        // 若有當季費用清單，過濾掉召喚物或非棋子單位（保留所有正式 1–5 費英雄）
        return Object.keys(unitCosts).length === 0 || unitCosts[id] !== undefined;
      })
      .map(([id, name]) => ({
        id,
        name: String(name),
        name_en: String(unitsEn[id] || ""),
        icon: `https://ap.tft.tools/img/s99/face/${id.toLowerCase()}.jpg?w=40`,
        cost: unitCosts[id] ?? 0,
        traits: (unitTraits[id] || [])
          .filter(
            (tid) =>
              !tid.includes("UniqueTrait") &&
              !tid.includes("StarTrait") &&
              Boolean(traitsTc[tid])
          )
          .map((tid) => String(traitsTc[tid])),
      }))
      .sort((a, b) => {
        const ca = a.cost || 99;
        const cb = b.cost || 99;
        if (ca !== cb) return ca - cb;
        return a.name.localeCompare(b.name, "zh-Hant");
      });

    const traits: ExplorerCatalogOption[] = Object.entries(traitsTc)
      .filter(([id]) => !id.includes("UniqueTrait") && !id.includes("StarTrait"))
      .map(([id, name]) => ({
        id,
        name: String(name),
        name_en: String(traitsEn[id] || ""),
        icon: `https://ap.tft.tools/static/trait-icons/${id.toLowerCase()}_w.svg`,
      }))
      .sort((a, b) => a.name.localeCompare(b.name, "zh-Hant"));

    const items: ExplorerCatalogOption[] = Object.entries(itemsTc)
      .filter(([id]) => !id.toLowerCase().includes("component_"))
      .map(([id, name]) => {
        const nameTc = String(name);
        const nameEn = String(itemsEn[id] || "");
        return {
          id,
          name: nameTc,
          name_en: nameEn,
          icon: `https://ap.tft.tools/img/items_s14/${id}.png?w=36`,
          category: classifyCat(id, nameTc, nameEn),
        };
      })
      .sort((a, b) => {
        const oa = catOrder[a.category || "craftable"] || 9;
        const ob = catOrder[b.category || "craftable"] || 9;
        if (oa !== ob) return oa - ob;
        return a.name.localeCompare(b.name, "zh-Hant");
      });

    return {
      patch_id: Number(raw.patch_id || 16243),
      patch: String(raw.patch || "19.1d"),
      units,
      traits,
      items,
    };
  } catch {
    return empty;
  }
}

export function loadMockMeta(): MetaApiResponse {
  if (!fs.existsSync(MOCK_PATH)) {
    throw new Error("找不到範例數據檔案 data/mock/mock_snapshots.json");
  }
  const raw = JSON.parse(fs.readFileSync(MOCK_PATH, "utf-8"));
  const comps: CompositionStat[] = (raw.compositions || []).map(
    (c: Record<string, unknown>) => {
      const champs = safeParseList(c.core_champions);
      const traits = safeParseList(c.core_traits);
      const placeScore = Number(c.score_place ?? 50);
      const top4Score = Number(c.score_top4 ?? 50);
      const winScore = Number(c.score_win ?? 50);
      const adjPlace = Number(c.adj_avg_place ?? 4.5);
      return {
        snapshot_date: String(c.snapshot_date ?? "2026-12-15"),
        comp_id: String(c.comp_id ?? ""),
        comp_name: String(c.comp_name ?? ""),
        comp_name_en: String(c.comp_name_en ?? ""),
        core_champions: champs,
        core_champions_en: safeParseList(c.core_champions_en),
        core_traits: traits,
        core_traits_en: safeParseList(c.core_traits_en),
        search_text: `${c.comp_name ?? ""} ${c.comp_name_en ?? ""} ${champs.join(" ")} ${traits.join(" ")}`,
        playstyle_tag: String(c.playstyle_tag ?? ""),
        team_planner_code: String(c.team_planner_code ?? ""),
        patch: String(c.patch ?? "Mock-Demo"),
        play_count: Number(c.play_count ?? 0),
        pick_rate: Number(c.pick_rate ?? 0),
        avg_place: Number(c.avg_place ?? 4.5),
        top4_rate: Number(c.top4_rate ?? 50),
        win_rate: Number(c.win_rate ?? 12.5),
        count_no_spat: Number(c.play_count ?? 0),
        place_no_spat: Number(c.avg_place ?? 4.5),
        adj_place_no_spat: adjPlace,
        count_single_spat: 0,
        place_single_spat: null,
        spat_dependency: null,
        placement_dist: [],
        place_std_dev: null,
        bayesian_m: Number(c.bayesian_m ?? 500),
        adj_avg_place: adjPlace,
        bayesian_shrinkage: Number(c.bayesian_shrinkage ?? 0),
        score_place: placeScore,
        score_place_no_spat: placeScore,
        score_top4: top4Score,
        score_win: winScore,
        tier_score_default: Number(
          (0.4 * placeScore + 0.35 * top4Score + 0.25 * winScore).toFixed(2)
        ),
        prev_snapshot_date: c.prev_snapshot_date
          ? String(c.prev_snapshot_date)
          : null,
        prev_avg_place: toNullableNumber(c.prev_avg_place),
        prev_adj_avg_place: toNullableNumber(c.prev_adj_avg_place),
        avg_place_delta: toNullableNumber(c.avg_place_delta),
        adj_place_delta: toNullableNumber(c.adj_place_delta),
        top4_rate_delta: toNullableNumber(c.top4_rate_delta),
        win_rate_delta: toNullableNumber(c.win_rate_delta),
        data_source: "mock_isolated_file",
      };
    }
  );

  const snapDate = String(raw.meta?.snapshot_date ?? "2026-12-15");
  return {
    is_mock: true,
    banner_label: String(
      raw.meta?.label ?? "範例數據（Mock Data）— 與正式 SQLite 數據庫完全隔離"
    ),
    active_date: snapDate,
    available_snapshots: [
      {
        snapshot_date: snapDate,
        patch: String(raw.meta?.patch ?? "Mock-Demo"),
        fetch_mode: "範例數據預覽 (Mock Data)",
        total_boards: 0,
        comp_count: comps.length,
        fetched_at: snapDate,
        processed_at: snapDate,
      },
    ],
    compositions: comps,
    global_items: [],
    explorer_catalog: loadExplorerCatalog(),
  };
}

async function openSqlDb() {
  if (!fs.existsSync(DB_PATH)) {
    throw new Error(
      "尚未建立本地數據庫 data/tft_meta.db，請先執行 `python scripts/update_all.py`。"
    );
  }
  const SQL = await getSqlJs();
  const fileBuffer = fs.readFileSync(DB_PATH);
  return new SQL.Database(fileBuffer);
}

export async function loadSqliteMeta(
  requestedDate?: string
): Promise<MetaApiResponse> {
  const db = await openSqlDb();
  const catalog = loadExplorerCatalog();

  try {
    const snapRes = db.exec(
      `SELECT * FROM snapshots ORDER BY snapshot_date DESC`
    );

    const snapshots: SnapshotMeta[] = [];
    if (snapRes.length > 0) {
      const cols = snapRes[0].columns;
      for (const row of snapRes[0].values) {
        const obj: Record<string, unknown> = {};
        cols.forEach((col, i) => {
          obj[col] = row[i];
        });
        snapshots.push({
          snapshot_date: String(obj.snapshot_date ?? ""),
          patch: String(obj.patch ?? "unknown"),
          patch_id: toNullableNumber(obj.patch_id),
          fetch_mode: String(obj.fetch_mode ?? ""),
          total_boards: Number(obj.total_boards ?? 0),
          comp_count: Number(obj.comp_count ?? 0),
          item_count: Number(obj.item_count ?? 0),
          fetched_at: String(obj.fetched_at ?? ""),
          processed_at: String(obj.processed_at ?? ""),
        });
      }
    }

    const activeDate =
      requestedDate && snapshots.some((s) => s.snapshot_date === requestedDate)
        ? requestedDate
        : snapshots[0]?.snapshot_date ?? "";

    if (!activeDate) {
      return {
        is_mock: false,
        active_date: "",
        available_snapshots: [],
        compositions: [],
        global_items: [],
        explorer_catalog: catalog,
      };
    }

    const stmt = db.prepare(
      `SELECT * FROM comp_stats WHERE snapshot_date = ? ORDER BY tier_score_default DESC`
    );
    stmt.bind([activeDate]);

    const compositions: CompositionStat[] = [];
    while (stmt.step()) {
      const r = stmt.getAsObject() as Record<string, unknown>;
      const adjPlace = Number(r.adj_avg_place ?? 4.5);
      const scorePlace = Number(r.score_place ?? 0);
      compositions.push({
        snapshot_date: String(r.snapshot_date ?? activeDate),
        comp_id: String(r.comp_id ?? ""),
        comp_name: String(r.comp_name ?? ""),
        comp_name_en: String(r.comp_name_en ?? ""),
        core_champions: safeParseList(r.core_champions),
        core_champions_en: safeParseList(r.core_champions_en),
        core_traits: safeParseList(r.core_traits),
        core_traits_en: safeParseList(r.core_traits_en),
        search_text: String(r.search_text ?? ""),
        playstyle_tag: String(r.playstyle_tag ?? ""),
        team_planner_code: String(r.team_planner_code ?? ""),
        patch: String(r.patch ?? ""),
        play_count: Number(r.play_count ?? 0),
        pick_rate: Number(r.pick_rate ?? 0),
        avg_place: Number(r.avg_place ?? 4.5),
        top4_rate: Number(r.top4_rate ?? 0),
        win_rate: Number(r.win_rate ?? 0),
        count_no_spat: Number(r.count_no_spat ?? 0),
        place_no_spat: toNullableNumber(r.place_no_spat),
        adj_place_no_spat: Number(r.adj_place_no_spat ?? adjPlace),
        count_single_spat: Number(r.count_single_spat ?? 0),
        place_single_spat: toNullableNumber(r.place_single_spat),
        spat_dependency: toNullableNumber(r.spat_dependency),
        placement_dist: safeParseNumArray(r.placement_dist),
        place_std_dev: toNullableNumber(r.place_std_dev),
        bayesian_m: Number(r.bayesian_m ?? 500),
        adj_avg_place: adjPlace,
        bayesian_shrinkage: Number(r.bayesian_shrinkage ?? 0),
        score_place: scorePlace,
        score_place_no_spat: Number(r.score_place_no_spat ?? scorePlace),
        score_top4: Number(r.score_top4 ?? 0),
        score_win: Number(r.score_win ?? 0),
        tier_score_default: Number(r.tier_score_default ?? 0),
        prev_snapshot_date: r.prev_snapshot_date
          ? String(r.prev_snapshot_date)
          : null,
        prev_avg_place: toNullableNumber(r.prev_avg_place),
        prev_adj_avg_place: toNullableNumber(r.prev_adj_avg_place),
        avg_place_delta: toNullableNumber(r.prev_avg_place !== null ? r.avg_place_delta : null),
        adj_place_delta: toNullableNumber(r.adj_place_delta),
        top4_rate_delta: toNullableNumber(r.top4_rate_delta),
        win_rate_delta: toNullableNumber(r.win_rate_delta),
        data_source: String(r.data_source ?? "tactics.tools"),
      });
    }
    stmt.free();

    // 載入當日各陣容核心英雄頭像與推薦裝備縮圖（直接從 comp_unit_items 聚合，毫秒級完成）
    const unitIconByName = new Map<string, string>();
    for (const u of catalog.units) {
      if (u.icon) {
        unitIconByName.set(u.name, u.icon);
        unitIconByName.set(u.name_en.toLowerCase(), u.icon);
      }
    }

    const compUnitItemsMap = new Map<
      string,
      Map<
        string,
        {
          unit_name: string;
          unit_icon: string;
          is_carry: boolean;
          items: Array<{
            item_id: string;
            item_name: string;
            item_icon: string;
            play_count: number;
            adj_item_delta: number;
            item_category: string;
          }>;
        }
      >
    >();

    const hasCompUiTable = db.exec(
      `SELECT name FROM sqlite_master WHERE type='table' AND name='comp_unit_items'`
    );
    if (hasCompUiTable.length > 0) {
      const uiStmt = db.prepare(
        `SELECT comp_id, unit_name, unit_icon, is_carry, item_id, item_name, item_icon,
                item_category, play_count, adj_item_delta
         FROM comp_unit_items
         WHERE snapshot_date = ? AND item_category = 'craftable' AND play_count > 0
         ORDER BY play_count DESC`
      );
      uiStmt.bind([activeDate]);
      while (uiStmt.step()) {
        const ur = uiStmt.getAsObject() as Record<string, unknown>;
        const cid = String(ur.comp_id ?? "");
        const uname = String(ur.unit_name ?? "");
        if (!cid || !uname) continue;

        let byUnit = compUnitItemsMap.get(cid);
        if (!byUnit) {
          byUnit = new Map();
          compUnitItemsMap.set(cid, byUnit);
        }
        let uEntry = byUnit.get(uname);
        if (!uEntry) {
          uEntry = {
            unit_name: uname,
            unit_icon: String(ur.unit_icon ?? unitIconByName.get(uname) ?? ""),
            is_carry: Number(ur.is_carry ?? 0) === 1,
            items: [],
          };
          byUnit.set(uname, uEntry);
        }
        uEntry.items.push({
          item_id: String(ur.item_id ?? ""),
          item_name: String(ur.item_name ?? ""),
          item_icon: String(ur.item_icon ?? ""),
          play_count: Number(ur.play_count ?? 0),
          adj_item_delta: Number(ur.adj_item_delta ?? 0),
          item_category: String(ur.item_category ?? "craftable"),
        });
      }
      uiStmt.free();
    }

    for (const comp of compositions) {
      const byUnit = compUnitItemsMap.get(comp.comp_id);
      const previews: ChampionPreview[] = comp.core_champions
        .slice(0, 7)
        .map((cname, idx) => {
          const uData = byUnit?.get(cname);
          const cnameEn = (comp.core_champions_en[idx] || "").toLowerCase();
          const icon =
            uData?.unit_icon ||
            unitIconByName.get(cname) ||
            unitIconByName.get(cnameEn) ||
            "";
          const isCarry = uData ? uData.is_carry : idx < 2;

          let topItems: ChampionPreviewItem[] = [];
          if (uData && uData.items.length > 0) {
            const maxPlay = Math.max(...uData.items.map((x) => x.play_count), 1);
            // 只在主 C 或高出裝佔比的核心前排顯示最多 3 件核心裝備縮圖，保持版面乾淨
            const minShowCount = isCarry ? 1 : Math.max(20, Math.round(comp.play_count * 0.08));
            const ranked = uData.items
              .filter((x) => x.play_count >= minShowCount && x.adj_item_delta <= 0.1)
              .sort((a, b) => {
                const sA = (a.play_count / maxPlay) * 0.6 - a.adj_item_delta * 1.2;
                const sB = (b.play_count / maxPlay) * 0.6 - b.adj_item_delta * 1.2;
                return sB - sA;
              })
              .slice(0, 3);
            topItems = ranked.map((it) => ({
              item_id: it.item_id,
              item_name: it.item_name,
              item_icon: it.item_icon,
            }));
          }

          return {
            unit_name: cname,
            unit_icon: icon,
            is_carry: isCarry,
            top_items: topItems,
          };
        });
      comp.champion_previews = previews;
    }

    // 載入全服裝備總表 (item_stats)
    const globalItems: GlobalItemStat[] = [];
    const hasItemTable = db.exec(
      `SELECT name FROM sqlite_master WHERE type='table' AND name='item_stats'`
    );
    if (hasItemTable.length > 0) {
      const iStmt = db.prepare(
        `SELECT * FROM item_stats WHERE snapshot_date = ? ORDER BY adj_avg_place ASC`
      );
      iStmt.bind([activeDate]);
      while (iStmt.step()) {
        const ir = iStmt.getAsObject() as Record<string, unknown>;
        globalItems.push({
          snapshot_date: String(ir.snapshot_date ?? activeDate),
          item_id: String(ir.item_id ?? ""),
          item_name: String(ir.item_name ?? ""),
          item_name_en: String(ir.item_name_en ?? ""),
          item_category: String(ir.item_category ?? "craftable") as ItemCategory,
          item_icon: String(ir.item_icon ?? ""),
          play_count: Number(ir.play_count ?? 0),
          pick_rate: Number(ir.pick_rate ?? 0),
          avg_place: Number(ir.avg_place ?? 4.5),
          adj_avg_place: Number(ir.adj_avg_place ?? 4.5),
          top4_rate: Number(ir.top4_rate ?? 50),
          win_rate: Number(ir.win_rate ?? 12.5),
          score_item: Number(ir.score_item ?? 50),
          top_users: safeParseTopUsers(ir.top_users),
          search_text: String(ir.search_text ?? ""),
          patch: String(ir.patch ?? ""),
        });
      }
      iStmt.free();
    }

    return {
      is_mock: false,
      active_date: activeDate,
      available_snapshots: snapshots,
      compositions,
      global_items: globalItems,
      explorer_catalog: catalog,
    };
  } finally {
    db.close();
  }
}

export async function loadCompUnitItems(
  compId: string,
  snapshotDate?: string
): Promise<CompUnitItemStat[]> {
  const db = await openSqlDb();
  try {
    const hasTable = db.exec(
      `SELECT name FROM sqlite_master WHERE type='table' AND name='comp_unit_items'`
    );
    if (hasTable.length === 0) return [];

    let targetDate = snapshotDate;
    if (!targetDate) {
      const latest = db.exec(
        `SELECT snapshot_date FROM snapshots ORDER BY snapshot_date DESC LIMIT 1`
      );
      targetDate = String(latest[0]?.values[0]?.[0] ?? "");
    }
    if (!targetDate) return [];

    const stmt = db.prepare(
      `SELECT * FROM comp_unit_items
       WHERE snapshot_date = ? AND comp_id = ?
       ORDER BY is_carry DESC, play_count DESC, adj_item_delta ASC`
    );
    stmt.bind([targetDate, compId]);

    const items: CompUnitItemStat[] = [];
    while (stmt.step()) {
      const r = stmt.getAsObject() as Record<string, unknown>;
      items.push({
        unit_id: String(r.unit_id ?? ""),
        unit_name: String(r.unit_name ?? ""),
        unit_name_en: String(r.unit_name_en ?? ""),
        unit_icon: String(r.unit_icon ?? ""),
        is_carry: Number(r.is_carry ?? 0) === 1,
        item_id: String(r.item_id ?? ""),
        item_name: String(r.item_name ?? ""),
        item_name_en: String(r.item_name_en ?? ""),
        item_category: String(r.item_category ?? "craftable") as ItemCategory,
        item_icon: String(r.item_icon ?? ""),
        play_count: Number(r.play_count ?? 0),
        avg_place: Number(r.avg_place ?? 4.5),
        adj_avg_place: Number(r.adj_avg_place ?? 4.5),
        top4_rate: Number(r.top4_rate ?? 0),
        win_rate: Number(r.win_rate ?? 0),
        item_delta: Number(r.item_delta ?? 0),
        adj_item_delta: Number(r.adj_item_delta ?? 0),
      });
    }
    stmt.free();
    return items;
  } finally {
    db.close();
  }
}

export function loadPatchNotesForVersion(patchStr: string): PatchNotesData | null {
  if (!patchStr || !fs.existsSync(PATCH_NOTES_DIR)) return null;
  const cleanMajorMinor = patchStr.replace(/[a-zA-Z]+$/, "").trim();
  const candidates = [
    `patch_${patchStr.replace(/[^0-9a-zA-Z]+/g, "_")}.json`,
    `patch_${cleanMajorMinor.replace(/[^0-9a-zA-Z]+/g, "_")}.json`,
  ];

  for (const fname of candidates) {
    const fpath = path.join(PATCH_NOTES_DIR, fname);
    if (fs.existsSync(fpath)) {
      try {
        return JSON.parse(fs.readFileSync(fpath, "utf-8")) as PatchNotesData;
      } catch {
        return null;
      }
    }
  }
  return null;
}

function matchNotesForComp(
  comp: CompositionStat,
  notes: PatchNotesData | null
): {
  matched: PatchNoteChange[];
  attribution: "direct_buff" | "direct_nerf" | "mixed" | "indirect_meta";
} {
  if (!notes || !notes.changes?.length) {
    return { matched: [], attribution: "indirect_meta" };
  }
  const haystack = [
    comp.comp_name,
    comp.comp_name_en,
    ...comp.core_champions,
    ...comp.core_champions_en,
    ...comp.core_traits,
    ...comp.core_traits_en,
  ]
    .join(" | ")
    .toLowerCase();

  const matched = notes.changes.filter((ch) => {
    if (ch.target_type !== "unit" && ch.target_type !== "trait") return false;
    return ch.aliases.some((alias) => {
      const a = alias.trim().toLowerCase();
      return a.length >= 2 && haystack.includes(a);
    });
  });

  if (matched.length === 0) {
    return { matched: [], attribution: "indirect_meta" };
  }
  const hasBuff = matched.some((m) => m.direction === "buff");
  const hasNerf = matched.some((m) => m.direction === "nerf");
  if (hasBuff && hasNerf) return { matched, attribution: "mixed" };
  if (hasBuff) return { matched, attribution: "direct_buff" };
  if (hasNerf) return { matched, attribution: "direct_nerf" };
  return { matched, attribution: "mixed" };
}

function matchNotesForItem(
  item: GlobalItemStat,
  notes: PatchNotesData | null
): PatchNoteChange[] {
  if (!notes || !notes.changes?.length) return [];
  const itemText = `${item.item_name} ${item.item_name_en}`.toLowerCase();
  const userText = item.top_users
    .map((u) => `${u.unit_name} ${u.unit_name_en}`)
    .join(" ")
    .toLowerCase();

  return notes.changes.filter((ch) => {
    if (ch.target_type === "item") {
      return ch.aliases.some((a) => itemText.includes(a.toLowerCase()));
    }
    if (ch.target_type === "unit" && userText) {
      return ch.aliases.some(
        (a) => a.trim().length >= 2 && userText.includes(a.toLowerCase())
      );
    }
    return false;
  });
}

export async function loadPatchComparison(
  fromDate?: string,
  toDate?: string
): Promise<PatchCompareResponse> {
  const latestMeta = await loadSqliteMeta();
  const snaps = latestMeta.available_snapshots; // ordered DESC (newest first)

  if (snaps.length < 2) {
    return {
      ok: true,
      from_snapshot: snaps[0] || null,
      to_snapshot: snaps[0] || null,
      available_snapshots: snaps,
      matched_comps: [],
      new_comps: [],
      dropped_comps: [],
      matched_items: [],
      patch_notes: snaps[0] ? loadPatchNotesForVersion(snaps[0].patch) : null,
    };
  }

  const resolvedTo =
    toDate && snaps.some((s) => s.snapshot_date === toDate)
      ? toDate
      : snaps[0].snapshot_date;
  const resolvedFrom =
    fromDate && snaps.some((s) => s.snapshot_date === fromDate)
      ? fromDate
      : snaps.find((s) => s.snapshot_date !== resolvedTo)?.snapshot_date ||
        snaps[snaps.length - 1].snapshot_date;

  const [fromMeta, toMeta] = await Promise.all([
    loadSqliteMeta(resolvedFrom),
    loadSqliteMeta(resolvedTo),
  ]);

  const fromSnap =
    snaps.find((s) => s.snapshot_date === resolvedFrom) || null;
  const toSnap = snaps.find((s) => s.snapshot_date === resolvedTo) || null;
  const patchNotes = toSnap ? loadPatchNotesForVersion(toSnap.patch) : null;

  const fromCompMap = new Map<string, CompositionStat>();
  for (const c of fromMeta.compositions) {
    fromCompMap.set(c.comp_id, c);
  }
  const toCompMap = new Map<string, CompositionStat>();
  for (const c of toMeta.compositions) {
    toCompMap.set(c.comp_id, c);
  }

  const unitIconMap = new Map<string, string>();
  for (const u of toMeta.explorer_catalog.units) {
    if (u.icon) {
      unitIconMap.set(u.name, u.icon);
      unitIconMap.set(u.name_en.toLowerCase(), u.icon);
    }
  }

  const matchedComps: CompPatchDiffRow[] = [];
  const newComps: CompositionStat[] = [];
  const droppedComps: CompositionStat[] = [];

  for (const tc of toMeta.compositions) {
    const fc = fromCompMap.get(tc.comp_id);
    if (!fc) {
      newComps.push(tc);
      continue;
    }
    const { matched, attribution } = matchNotesForComp(tc, patchNotes);
    const carryName = tc.core_champions[0] || tc.comp_name;
    const carryEn = (tc.core_champions_en[0] || "").toLowerCase();
    const carryIcon =
      tc.champion_previews?.[0]?.unit_icon ||
      unitIconMap.get(carryName) ||
      unitIconMap.get(carryEn) ||
      "";
    matchedComps.push({
      comp_id: tc.comp_id,
      comp_name: tc.comp_name,
      core_champions: tc.core_champions,
      core_traits: tc.core_traits,
      carry_name: carryName,
      carry_icon: carryIcon,
      playstyle_tag: tc.playstyle_tag,
      from_play_count: fc.play_count,
      to_play_count: tc.play_count,
      play_count_diff: tc.play_count - fc.play_count,
      from_pick_rate: fc.pick_rate,
      to_pick_rate: tc.pick_rate,
      pick_rate_diff: Number((tc.pick_rate - fc.pick_rate).toFixed(3)),
      from_avg_place: fc.avg_place,
      to_avg_place: tc.avg_place,
      avg_place_diff: Number((tc.avg_place - fc.avg_place).toFixed(2)),
      from_adj_place: fc.adj_avg_place,
      to_adj_place: tc.adj_avg_place,
      adj_place_diff: Number((tc.adj_avg_place - fc.adj_avg_place).toFixed(2)),
      from_top4_rate: fc.top4_rate,
      to_top4_rate: tc.top4_rate,
      top4_diff: Number((tc.top4_rate - fc.top4_rate).toFixed(1)),
      from_win_rate: fc.win_rate,
      to_win_rate: tc.win_rate,
      win_diff: Number((tc.win_rate - fc.win_rate).toFixed(1)),
      matched_notes: matched,
      attribution_type: attribution,
    });
  }

  for (const fc of fromMeta.compositions) {
    if (!toCompMap.has(fc.comp_id)) {
      droppedComps.push(fc);
    }
  }

  matchedComps.sort((a, b) => a.adj_place_diff - b.adj_place_diff);
  newComps.sort((a, b) => a.adj_avg_place - b.adj_avg_place);
  droppedComps.sort((a, b) => b.play_count - a.play_count);

  // 比對全服裝備差異
  const fromItemMap = new Map<string, GlobalItemStat>();
  for (const it of fromMeta.global_items) {
    fromItemMap.set(it.item_id, it);
  }
  const matchedItems: ItemPatchDiffRow[] = [];
  for (const ti of toMeta.global_items) {
    const fi = fromItemMap.get(ti.item_id);
    if (!fi) continue;
    matchedItems.push({
      item_id: ti.item_id,
      item_name: ti.item_name,
      item_category: ti.item_category,
      item_icon: ti.item_icon,
      from_play_count: fi.play_count,
      to_play_count: ti.play_count,
      from_adj_place: fi.adj_avg_place,
      to_adj_place: ti.adj_avg_place,
      adj_place_diff: Number((ti.adj_avg_place - fi.adj_avg_place).toFixed(2)),
      from_top4_rate: fi.top4_rate,
      to_top4_rate: ti.top4_rate,
      top4_diff: Number((ti.top4_rate - fi.top4_rate).toFixed(1)),
      from_win_rate: fi.win_rate,
      to_win_rate: ti.win_rate,
      win_diff: Number((ti.win_rate - fi.win_rate).toFixed(1)),
      top_users: ti.top_users,
      matched_notes: matchNotesForItem(ti, patchNotes),
    });
  }
  matchedItems.sort((a, b) => a.adj_place_diff - b.adj_place_diff);

  return {
    ok: true,
    from_snapshot: fromSnap,
    to_snapshot: toSnap,
    available_snapshots: snaps,
    matched_comps: matchedComps,
    new_comps: newComps,
    dropped_comps: droppedComps,
    matched_items: matchedItems,
    patch_notes: patchNotes,
  };
}
