export type ItemCategory =
  | "craftable"
  | "artifact"
  | "radiant"
  | "emblem"
  | "support";

export interface ChampionPreviewItem {
  item_id: string;
  item_name: string;
  item_icon: string;
}

export interface ChampionPreview {
  unit_name: string;
  unit_icon: string;
  is_carry: boolean;
  top_items: ChampionPreviewItem[];
}

export interface CompositionStat {
  snapshot_date: string;
  comp_id: string;
  comp_name: string;
  comp_name_en: string;
  core_champions: string[];
  core_champions_en: string[];
  core_traits: string[];
  core_traits_en: string[];
  champion_previews?: ChampionPreview[];
  search_text: string;
  playstyle_tag: string;
  team_planner_code: string;
  patch: string;
  play_count: number;
  pick_rate: number;
  avg_place: number;
  top4_rate: number;
  win_rate: number;
  count_no_spat: number;
  place_no_spat: number | null;
  adj_place_no_spat: number;
  count_single_spat: number;
  place_single_spat: number | null;
  spat_dependency: number | null;
  placement_dist: number[];
  place_std_dev: number | null;
  bayesian_m: number;
  adj_avg_place: number;
  bayesian_shrinkage: number;
  score_place: number;
  score_place_no_spat: number;
  score_top4: number;
  score_win: number;
  tier_score_default: number;
  prev_snapshot_date: string | null;
  prev_avg_place: number | null;
  prev_adj_avg_place: number | null;
  avg_place_delta: number | null;
  adj_place_delta: number | null;
  top4_rate_delta: number | null;
  win_rate_delta: number | null;
  data_source: string;
}

export interface CompUnitItemStat {
  unit_id: string;
  unit_name: string;
  unit_name_en: string;
  unit_icon: string;
  is_carry: boolean;
  item_id: string;
  item_name: string;
  item_name_en: string;
  item_category: ItemCategory;
  item_icon: string;
  play_count: number;
  avg_place: number;
  adj_avg_place: number;
  top4_rate: number;
  win_rate: number;
  item_delta: number;
  adj_item_delta: number;
}

export interface ItemTopUser {
  unit_id: string;
  unit_name: string;
  unit_name_en: string;
  unit_icon: string;
  delta: number;
}

export interface GlobalItemStat {
  snapshot_date: string;
  item_id: string;
  item_name: string;
  item_name_en: string;
  item_category: ItemCategory;
  item_icon: string;
  play_count: number;
  pick_rate: number;
  avg_place: number;
  adj_avg_place: number;
  top4_rate: number;
  win_rate: number;
  score_item: number;
  top_users: ItemTopUser[];
  search_text: string;
  patch: string;
}

export interface ExplorerCatalogOption {
  id: string;
  name: string;
  name_en: string;
  icon?: string;
  category?: string;
  cost?: number;
  traits?: string[];
}

export interface ExplorerCatalog {
  patch_id: number;
  patch: string;
  units: ExplorerCatalogOption[];
  traits: ExplorerCatalogOption[];
  items: ExplorerCatalogOption[];
}

export interface PatreonAuthStatus {
  connected: boolean;
  has_storage_state: boolean;
  tier: string | null;
  updated_at: string | null;
  message: string;
}

export interface ExplorerFilterInput {
  type: "unit" | "item" | "trait";
  id: string;
  star?: number;
  unit_id?: string;
  tier?: number;
  exclude?: boolean;
}

export interface ExplorerItemResult {
  unit_id: string;
  unit_name: string;
  unit_icon: string;
  is_focus_unit: boolean;
  item_id: string;
  item_name: string;
  item_name_en: string;
  item_category: ItemCategory;
  item_icon: string;
  play_count: number;
  play_rate: number;
  avg_place: number;
  adj_avg_place: number;
  top4_rate: number;
  win_rate: number;
  delta: number;
  adj_delta: number;
}

export interface ExplorerUnitResult {
  unit_id: string;
  unit_name: string;
  unit_icon: string;
  play_count: number;
  play_rate: number;
  avg_place: number;
  adj_avg_place?: number;
  top4_rate: number;
  win_rate: number;
  delta: number;
  adj_delta: number;
}

export interface ExplorerTraitResult {
  trait_id: string;
  base_trait_id?: string;
  tier?: number;
  trait_name: string;
  trait_icon?: string;
  play_count: number;
  play_rate: number;
  avg_place: number;
  adj_avg_place?: number;
  top4_rate?: number;
  win_rate?: number;
  delta: number;
  adj_delta: number;
}

export interface ExplorerQueryResponse {
  ok: boolean;
  requires_patreon?: boolean;
  patreon_active?: boolean;
  error?: string;
  endpoint_used?: string;
  base?: {
    play_count: number;
    avg_place: number;
    top4_rate: number;
    win_rate: number;
  };
  items?: ExplorerItemResult[];
  units?: ExplorerUnitResult[];
  traits?: ExplorerTraitResult[];
}

export interface SnapshotMeta {
  snapshot_date: string;
  patch: string;
  patch_id?: number | null;
  fetch_mode: string;
  total_boards: number;
  comp_count: number;
  item_count?: number;
  fetched_at: string;
  processed_at: string;
}

export interface MetaApiResponse {
  is_mock: boolean;
  banner_label?: string;
  active_date: string;
  available_snapshots: SnapshotMeta[];
  compositions: CompositionStat[];
  global_items: GlobalItemStat[];
  explorer_catalog: ExplorerCatalog;
}

export interface WeightConfig {
  place: number;
  top4: number;
  win: number;
}

export interface PatchNoteChange {
  id: string;
  target_type: "system" | "trait" | "unit" | "item";
  target_name: string;
  aliases: string[];
  direction: "buff" | "nerf" | "adjust";
  summary: string;
}

export interface PatchNotesData {
  patch: string;
  release_date?: string;
  hotfix_note?: string;
  source_url?: string;
  overview?: string;
  changes: PatchNoteChange[];
}

export interface CompPatchDiffRow {
  comp_id: string;
  comp_name: string;
  core_champions: string[];
  core_traits: string[];
  carry_name: string;
  carry_icon: string;
  playstyle_tag: string;
  from_play_count: number;
  to_play_count: number;
  play_count_diff: number;
  from_pick_rate: number;
  to_pick_rate: number;
  pick_rate_diff: number;
  from_avg_place: number;
  to_avg_place: number;
  avg_place_diff: number;
  from_adj_place: number;
  to_adj_place: number;
  adj_place_diff: number;
  from_top4_rate: number;
  to_top4_rate: number;
  top4_diff: number;
  from_win_rate: number;
  to_win_rate: number;
  win_diff: number;
  matched_notes: PatchNoteChange[];
  attribution_type: "direct_buff" | "direct_nerf" | "mixed" | "indirect_meta";
}

export interface ItemPatchDiffRow {
  item_id: string;
  item_name: string;
  item_category: ItemCategory;
  item_icon: string;
  from_play_count: number;
  to_play_count: number;
  from_adj_place: number;
  to_adj_place: number;
  adj_place_diff: number;
  from_top4_rate: number;
  to_top4_rate: number;
  top4_diff: number;
  from_win_rate: number;
  to_win_rate: number;
  win_diff: number;
  top_users: ItemTopUser[];
  matched_notes: PatchNoteChange[];
}

export interface PatchCompareResponse {
  ok: boolean;
  from_snapshot: SnapshotMeta | null;
  to_snapshot: SnapshotMeta | null;
  available_snapshots: SnapshotMeta[];
  matched_comps: CompPatchDiffRow[];
  new_comps: CompositionStat[];
  dropped_comps: CompositionStat[];
  matched_items: ItemPatchDiffRow[];
  patch_notes: PatchNotesData | null;
}

