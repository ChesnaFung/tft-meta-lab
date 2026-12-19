import React from "react";
import { loadSqliteMeta } from "@/lib/db";
import MetaLabDashboard from "@/components/MetaLabDashboard";
import { MetaApiResponse } from "@/types/meta";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  let initialData: MetaApiResponse;

  try {
    initialData = await loadSqliteMeta();
  } catch (err) {
    console.error("[HomePage] Failed to load SQLite meta:", err);
    initialData = {
      is_mock: false,
      active_date: "",
      available_snapshots: [],
      compositions: [],
      global_items: [],
      explorer_catalog: {
        patch_id: 16243,
        patch: "19.1d",
        units: [],
        traits: [],
        items: [],
      },
    };
  }

  return <MetaLabDashboard initialData={initialData} />;
}
