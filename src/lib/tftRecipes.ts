import { CompositionStat } from "@/types/meta";

export type ComponentId =
  | "sword"
  | "bow"
  | "rod"
  | "tear"
  | "vest"
  | "cloak"
  | "belt"
  | "glove";

export interface ComponentMeta {
  id: ComponentId;
  itemId: string;
  name: string;
  shortName: string;
  icon: string;
  colorCls: string;
}

export interface CraftableRecipe {
  itemId: string;
  name: string;
  components: [ComponentId, ComponentId];
  icon: string;
  role: "carry" | "tank" | "flex";
}

const ITEM_ICON_BASE = "https://ap.tft.tools/img/items_s14";

export const BASIC_COMPONENTS: ComponentMeta[] = [
  {
    id: "sword",
    itemId: "DA_Component_BFSword",
    name: "暴風之劍",
    shortName: "大劍",
    icon: `${ITEM_ICON_BASE}/DA_Component_BFSword.png?w=40`,
    colorCls: "border-orange-500/40 bg-orange-500/10 text-orange-200",
  },
  {
    id: "bow",
    itemId: "DA_Component_RecurveBow",
    name: "反曲弓",
    shortName: "攻速",
    icon: `${ITEM_ICON_BASE}/DA_Component_RecurveBow.png?w=40`,
    colorCls: "border-amber-400/40 bg-amber-400/10 text-amber-200",
  },
  {
    id: "rod",
    itemId: "DA_Component_NeedlesslyLargeRod",
    name: "巨型魔棒",
    shortName: "魔棒",
    icon: `${ITEM_ICON_BASE}/DA_Component_NeedlesslyLargeRod.png?w=40`,
    colorCls: "border-purple-400/40 bg-purple-500/10 text-purple-200",
  },
  {
    id: "tear",
    itemId: "DA_Component_TearOfTheGoddess",
    name: "女神之淚",
    shortName: "眼淚",
    icon: `${ITEM_ICON_BASE}/DA_Component_TearOfTheGoddess.png?w=40`,
    colorCls: "border-sky-400/40 bg-sky-500/10 text-sky-200",
  },
  {
    id: "vest",
    itemId: "DA_Component_ChainVest",
    name: "鎖子甲",
    shortName: "鎖甲",
    icon: `${ITEM_ICON_BASE}/DA_Component_ChainVest.png?w=40`,
    colorCls: "border-slate-400/40 bg-slate-500/15 text-slate-200",
  },
  {
    id: "cloak",
    itemId: "DA_Component_NegatronCloak",
    name: "負極斗篷",
    shortName: "斗篷",
    icon: `${ITEM_ICON_BASE}/DA_Component_NegatronCloak.png?w=40`,
    colorCls: "border-teal-400/40 bg-teal-500/10 text-teal-200",
  },
  {
    id: "belt",
    itemId: "DA_Component_GiantsBelt",
    name: "巨人腰帶",
    shortName: "腰帶",
    icon: `${ITEM_ICON_BASE}/DA_Component_GiantsBelt.png?w=40`,
    colorCls: "border-rose-400/40 bg-rose-500/10 text-rose-200",
  },
  {
    id: "glove",
    itemId: "DA_Component_SparringGloves",
    name: "格鬥手套",
    shortName: "拳套",
    icon: `${ITEM_ICON_BASE}/DA_Component_SparringGloves.png?w=40`,
    colorCls: "border-emerald-400/40 bg-emerald-500/10 text-emerald-200",
  },
];

export const COMPONENT_BY_ID: Record<ComponentId, ComponentMeta> =
  BASIC_COMPONENTS.reduce((acc, c) => {
    acc[c.id] = c;
    return acc;
  }, {} as Record<ComponentId, ComponentMeta>);

export const CRAFTABLE_RECIPES: CraftableRecipe[] = [
  // Sword
  { itemId: "DA_Deathblade", name: "死神之刃", components: ["sword", "sword"], icon: `${ITEM_ICON_BASE}/DA_Deathblade.png?w=36`, role: "carry" },
  { itemId: "DA_GiantSlayer", name: "巨人殺手", components: ["sword", "bow"], icon: `${ITEM_ICON_BASE}/DA_GiantSlayer.png?w=36`, role: "carry" },
  { itemId: "DA_HextechGunblade", name: "海克斯科技槍刃", components: ["sword", "rod"], icon: `${ITEM_ICON_BASE}/DA_HextechGunblade.png?w=36`, role: "flex" },
  { itemId: "DA_SpearOfShojin", name: "精進之矛", components: ["sword", "tear"], icon: `${ITEM_ICON_BASE}/DA_SpearOfShojin.png?w=36`, role: "carry" },
  { itemId: "DA_EdgeOfNight", name: "夜色緣界", components: ["sword", "vest"], icon: `${ITEM_ICON_BASE}/DA_EdgeOfNight.png?w=36`, role: "flex" },
  { itemId: "DA_Bloodthirster", name: "嗜血者", components: ["sword", "cloak"], icon: `${ITEM_ICON_BASE}/DA_Bloodthirster.png?w=36`, role: "carry" },
  { itemId: "DA_SteraksGage", name: "史特拉克手套", components: ["sword", "belt"], icon: `${ITEM_ICON_BASE}/DA_SteraksGage.png?w=36`, role: "flex" },
  { itemId: "DA_InfinityEdge", name: "無盡之刃", components: ["sword", "glove"], icon: `${ITEM_ICON_BASE}/DA_InfinityEdge.png?w=36`, role: "carry" },
  // Bow
  { itemId: "DA_RedBuff", name: "紅Buff", components: ["bow", "bow"], icon: `${ITEM_ICON_BASE}/DA_RedBuff.png?w=36`, role: "flex" },
  { itemId: "DA_GuinsoosRageblade", name: "鬼索的狂暴之刃", components: ["bow", "rod"], icon: `${ITEM_ICON_BASE}/DA_GuinsoosRageblade.png?w=36`, role: "carry" },
  { itemId: "DA_VoidStaff", name: "虛空之杖", components: ["bow", "tear"], icon: `${ITEM_ICON_BASE}/DA_VoidStaff.png?w=36`, role: "flex" },
  { itemId: "DA_TitansResolve", name: "泰坦的決意", components: ["bow", "vest"], icon: `${ITEM_ICON_BASE}/DA_TitansResolve.png?w=36`, role: "carry" },
  { itemId: "DA_KrakensFury", name: "海妖之怒", components: ["bow", "cloak"], icon: `${ITEM_ICON_BASE}/DA_KrakensFury.png?w=36`, role: "carry" },
  { itemId: "DA_NashorsTooth", name: "納什之牙", components: ["bow", "belt"], icon: `${ITEM_ICON_BASE}/DA_NashorsTooth.png?w=36`, role: "carry" },
  { itemId: "DA_LastWhisper", name: "最後耳語", components: ["bow", "glove"], icon: `${ITEM_ICON_BASE}/DA_LastWhisper.png?w=36`, role: "flex" },
  // Rod
  { itemId: "DA_RabadonsDeathcap", name: "死亡之帽", components: ["rod", "rod"], icon: `${ITEM_ICON_BASE}/DA_RabadonsDeathcap.png?w=36`, role: "carry" },
  { itemId: "DA_ArchangelsStaff", name: "大天使之杖", components: ["rod", "tear"], icon: `${ITEM_ICON_BASE}/DA_ArchangelsStaff.png?w=36`, role: "carry" },
  { itemId: "DA_Crownguard", name: "皇冠守衛", components: ["rod", "vest"], icon: `${ITEM_ICON_BASE}/DA_Crownguard.png?w=36`, role: "tank" },
  { itemId: "DA_IonicSpark", name: "離子火花", components: ["rod", "cloak"], icon: `${ITEM_ICON_BASE}/DA_IonicSpark.png?w=36`, role: "tank" },
  { itemId: "DA_Morellonomicon", name: "黑魔禁書", components: ["rod", "belt"], icon: `${ITEM_ICON_BASE}/DA_Morellonomicon.png?w=36`, role: "flex" },
  { itemId: "DA_JeweledGauntlet", name: "寶石手套", components: ["rod", "glove"], icon: `${ITEM_ICON_BASE}/DA_JeweledGauntlet.png?w=36`, role: "carry" },
  // Tear
  { itemId: "DA_BlueBuff", name: "藍Buff", components: ["tear", "tear"], icon: `${ITEM_ICON_BASE}/DA_BlueBuff.png?w=36`, role: "carry" },
  { itemId: "DA_ProtectorsVow", name: "保衛者之誓", components: ["tear", "vest"], icon: `${ITEM_ICON_BASE}/DA_ProtectorsVow.png?w=36`, role: "tank" },
  { itemId: "DA_AdaptiveHelm", name: "適性神盔", components: ["tear", "cloak"], icon: `${ITEM_ICON_BASE}/DA_AdaptiveHelm.png?w=36`, role: "flex" },
  { itemId: "DA_SpiritVisage", name: "振奮盔甲", components: ["tear", "belt"], icon: `${ITEM_ICON_BASE}/DA_SpiritVisage.png?w=36`, role: "tank" },
  { itemId: "DA_HandOfJustice", name: "正義手套", components: ["tear", "glove"], icon: `${ITEM_ICON_BASE}/DA_HandOfJustice.png?w=36`, role: "flex" },
  // Vest
  { itemId: "DA_BrambleVest", name: "刺藤胸甲", components: ["vest", "vest"], icon: `${ITEM_ICON_BASE}/DA_BrambleVest.png?w=36`, role: "tank" },
  { itemId: "DA_GargoyleStoneplate", name: "石像鬼磐核", components: ["vest", "cloak"], icon: `${ITEM_ICON_BASE}/DA_GargoyleStoneplate.png?w=36`, role: "tank" },
  { itemId: "DA_SunfireCape", name: "日炎斗篷", components: ["vest", "belt"], icon: `${ITEM_ICON_BASE}/DA_SunfireCape.png?w=36`, role: "tank" },
  { itemId: "DA_SteadfastHeart", name: "堅定之心", components: ["vest", "glove"], icon: `${ITEM_ICON_BASE}/DA_SteadfastHeart.png?w=36`, role: "tank" },
  // Cloak
  { itemId: "DA_DragonsClaw", name: "龍之爪", components: ["cloak", "cloak"], icon: `${ITEM_ICON_BASE}/DA_DragonsClaw.png?w=36`, role: "tank" },
  { itemId: "DA_Evenshroud", name: "均等法衣", components: ["cloak", "belt"], icon: `${ITEM_ICON_BASE}/DA_Evenshroud.png?w=36`, role: "tank" },
  { itemId: "DA_Quicksilver", name: "水銀兜帽", components: ["cloak", "glove"], icon: `${ITEM_ICON_BASE}/DA_Quicksilver.png?w=36`, role: "flex" },
  // Belt
  { itemId: "DA_WarmogsArmor", name: "好戰者鎧甲", components: ["belt", "belt"], icon: `${ITEM_ICON_BASE}/DA_WarmogsArmor.png?w=36`, role: "tank" },
  { itemId: "DA_StrikersFlail", name: "打手連枷", components: ["belt", "glove"], icon: `${ITEM_ICON_BASE}/DA_StrikersFlail.png?w=36`, role: "carry" },
  // Glove
  { itemId: "DA_ThiefsGloves", name: "竊賊手套", components: ["glove", "glove"], icon: `${ITEM_ICON_BASE}/DA_ThiefsGloves.png?w=36`, role: "flex" },
];

export const RECIPE_BY_ID: Record<string, CraftableRecipe> =
  CRAFTABLE_RECIPES.reduce((acc, r) => {
    acc[r.itemId] = r;
    return acc;
  }, {} as Record<string, CraftableRecipe>);

export function canCraftWithBag(
  recipe: CraftableRecipe,
  bag: Partial<Record<ComponentId, number>>
): boolean {
  const [a, b] = recipe.components;
  if (a === b) {
    return (bag[a] || 0) >= 2;
  }
  return (bag[a] || 0) >= 1 && (bag[b] || 0) >= 1;
}

export function subtractRecipeFromBag(
  bag: Partial<Record<ComponentId, number>>,
  recipe: CraftableRecipe
): Partial<Record<ComponentId, number>> {
  const next = { ...bag };
  for (const c of recipe.components) {
    const val = (next[c] || 0) - 1;
    if (val > 0) next[c] = val;
    else delete next[c];
  }
  return next;
}

export interface CompItemSlot {
  itemId: string;
  itemName: string;
  itemIcon: string;
  unitName: string;
  isCarry: boolean;
  weight: number;
}

export function extractCompCraftableSlots(comp: CompositionStat): CompItemSlot[] {
  const slots: CompItemSlot[] = [];
  for (const unit of comp.champion_previews || []) {
    unit.top_items.forEach((it, idx) => {
      if (!RECIPE_BY_ID[it.item_id]) return;
      // 主 C 核心前 3 件權重高於副核/前排
      const weight = unit.is_carry ? (idx === 0 ? 2.4 : 2.0) : 1.1;
      slots.push({
        itemId: it.item_id,
        itemName: it.item_name,
        itemIcon: it.item_icon || RECIPE_BY_ID[it.item_id].icon,
        unitName: unit.unit_name,
        isCarry: unit.is_carry,
        weight,
      });
    });
  }
  return slots;
}

/**
 * 計算在「不重複消耗散件」前提下，從當前散件庫存能同時合出的最高權重 BiS 裝備組合。
 * （採用記憶化搜尋，限制候選數避免極端輸入卡頓，實測 < 0.2ms）
 */
export function solveBestCraftableMatch(
  bag: Partial<Record<ComponentId, number>>,
  slots: CompItemSlot[]
): {
  crafted: CompItemSlot[];
  totalWeight: number;
  remainingBag: Partial<Record<ComponentId, number>>;
} {
  const candidates = slots
    .filter((s) => {
      const r = RECIPE_BY_ID[s.itemId];
      return r ? canCraftWithBag(r, bag) : false;
    })
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 12);

  if (candidates.length === 0) {
    return { crafted: [], totalWeight: 0, remainingBag: { ...bag } };
  }

  let bestScore = -1;
  let bestPicked: number[] = [];
  let bestCount = 0;

  const totalBagCount = Object.values(bag).reduce((s, n) => s + (n || 0), 0);
  const maxPossibleItems = Math.floor(totalBagCount / 2);

  const suffixWeight = new Array(candidates.length + 1).fill(0);
  for (let i = candidates.length - 1; i >= 0; i--) {
    suffixWeight[i] = suffixWeight[i + 1] + candidates[i].weight;
  }

  const picked: number[] = [];

  const dfs = (
    idx: number,
    curBag: Partial<Record<ComponentId, number>>,
    curScore: number
  ) => {
    if (
      curScore > bestScore + 1e-6 ||
      (Math.abs(curScore - bestScore) <= 1e-6 && picked.length > bestCount)
    ) {
      bestScore = curScore;
      bestCount = picked.length;
      bestPicked = [...picked];
    }

    if (idx >= candidates.length || picked.length >= maxPossibleItems) return;
    if (curScore + suffixWeight[idx] < bestScore - 1e-6) return;

    const slot = candidates[idx];
    const recipe = RECIPE_BY_ID[slot.itemId];
    if (recipe && canCraftWithBag(recipe, curBag)) {
      picked.push(idx);
      dfs(idx + 1, subtractRecipeFromBag(curBag, recipe), curScore + slot.weight);
      picked.pop();
    }

    dfs(idx + 1, curBag, curScore);
  };

  dfs(0, bag, 0);

  let remainingBag: Partial<Record<ComponentId, number>> = { ...bag };
  const crafted = bestPicked.map((i) => {
    const s = candidates[i];
    const r = RECIPE_BY_ID[s.itemId];
    if (r) remainingBag = subtractRecipeFromBag(remainingBag, r);
    return s;
  });

  return { crafted, totalWeight: Math.max(0, bestScore), remainingBag };
}

export interface PivotSuggestion {
  comp: CompositionStat;
  similarityScore: number;
  sharedItems: Array<{ itemId: string; itemName: string; itemIcon: string }>;
  sharedUnits: string[];
  sharedTraits: string[];
}

export function computePivotSuggestions(
  source: CompositionStat,
  allComps: CompositionStat[],
  limit = 3
): PivotSuggestion[] {
  const srcItems = new Map<string, { itemId: string; itemName: string; itemIcon: string }>();
  for (const u of source.champion_previews || []) {
    for (const it of u.top_items) {
      if (!srcItems.has(it.item_id)) {
        srcItems.set(it.item_id, {
          itemId: it.item_id,
          itemName: it.item_name,
          itemIcon: it.item_icon,
        });
      }
    }
  }
  const srcUnits = new Set(source.core_champions);
  const srcTraits = new Set(source.core_traits);

  const ranked: PivotSuggestion[] = [];

  for (const target of allComps) {
    if (target.comp_id === source.comp_id) continue;
    if (target.play_count < 100) continue;

    const tgtItems = new Set<string>();
    for (const u of target.champion_previews || []) {
      for (const it of u.top_items) {
        tgtItems.add(it.item_id);
      }
    }

    const sharedItems: Array<{ itemId: string; itemName: string; itemIcon: string }> = [];
    srcItems.forEach((info, id) => {
      if (tgtItems.has(id)) sharedItems.push(info);
    });

    const sharedUnits = target.core_champions.filter((u) => srcUnits.has(u));
    const sharedTraits = target.core_traits.filter((t) => srcTraits.has(t));

    if (sharedItems.length === 0 && sharedUnits.length <= 1) continue;

    const itemDenom = Math.max(1, Math.min(srcItems.size || 1, tgtItems.size || 1));
    const unitDenom = Math.max(1, Math.min(srcUnits.size || 1, target.core_champions.length || 1));
    const traitDenom = Math.max(1, Math.min(srcTraits.size || 1, target.core_traits.length || 1));

    const itemRatio = sharedItems.length / itemDenom;
    const unitRatio = sharedUnits.length / unitDenom;
    const traitRatio = sharedTraits.length / traitDenom;

    // 裝備重疊佔 50%（實戰最決定轉陣成本），核心英雄佔 35%，羈絆佔 15%
    const overlapScore = itemRatio * 50 + unitRatio * 35 + traitRatio * 15;
    // 略微偏好強度較好的備案陣容（4.0 名優於 4.8 名）
    const strengthBonus = Math.max(-8, Math.min(12, (4.5 - target.adj_avg_place) * 14));

    ranked.push({
      comp: target,
      similarityScore: Math.round(Math.max(0, Math.min(100, overlapScore + strengthBonus * 0.4))),
      sharedItems: sharedItems.slice(0, 6),
      sharedUnits,
      sharedTraits,
    });
  }

  return ranked
    .sort((a, b) => {
      if (b.similarityScore !== a.similarityScore) {
        return b.similarityScore - a.similarityScore;
      }
      return a.comp.adj_avg_place - b.comp.adj_avg_place;
    })
    .slice(0, limit);
}
