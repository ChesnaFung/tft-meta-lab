"use client";

import React, { useEffect } from "react";
import { BookOpen, X, Scale, Compass, Sliders, TrendingUp } from "lucide-react";

interface DataScienceDrawerProps {
  open: boolean;
  onClose: () => void;
}

export default function DataScienceDrawer({
  open,
  onClose,
}: DataScienceDrawerProps) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && open) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm transition-opacity"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="數據指標小教室"
    >
      <div
        className="relative flex h-full w-full max-w-xl flex-col border-l border-slate-700/80 bg-[#0d1322] text-slate-100 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 抽屜標題列 */}
        <div className="flex items-center justify-between border-b border-slate-800 bg-[#11192c] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-cyan-500/15 text-cyan-400 ring-1 ring-cyan-500/30">
              <BookOpen className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold tracking-wide text-white">
                數據指標小教室
              </h2>
              <p className="text-xs text-slate-400">
                邊打戰棋邊學 Data Science 核心統計思維
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-800 hover:text-white"
            aria-label="關閉小教室"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* 教學內容區 */}
        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-6 text-sm leading-relaxed text-slate-300">
          {/* 主題 1：貝氏修正名次 */}
          <section className="rounded-xl border border-cyan-500/25 bg-slate-900/70 p-5">
            <div className="mb-2.5 flex items-center gap-2 text-cyan-300">
              <Scale className="h-4 w-4 shrink-0" />
              <h3 className="text-base font-semibold">
                1. 點解要睇「貝氏修正名次」而唔直接排原始名次？
              </h3>
            </div>
            <p className="mb-3 text-slate-300">
              喺爬蟲抓返嚟嘅真實數據入面，經常會見到某套冷門陣容<strong>只打咗 30 場</strong>，平均名次卻高達{" "}
              <span className="font-mono text-amber-300">4.15</span>；而另一套主流陣容打咗{" "}
              <strong>12,000 場</strong>，平均名次係{" "}
              <span className="font-mono text-emerald-300">4.18</span>。如果直接按原始平均名次排序，30 場嘅冷門陣就會霸佔榜首——呢個喺統計學叫做
              <strong className="text-white">「細樣本偏差（Small-Sample Bias）」</strong>或倖存者偏差（通常只有天胡先會轉去玩冷門陣）。
            </p>
            <div className="mb-3 rounded-lg border border-slate-700/80 bg-[#080c16] p-3 font-mono text-xs text-cyan-200">
              adj_avg_place = (play_count × avg_place + m × 4.5) / (play_count + m)
            </div>
            <ul className="space-y-1.5 text-xs text-slate-300">
              <li>
                • <strong className="text-white">先驗期望值 4.5</strong>：聯盟戰棋一局有 8 位玩家，所有名次{" "}
                <code className="rounded bg-slate-800 px-1 py-0.5">(1+2+…+8)/8 = 4.5</code>，即未有任何證據前，一套陣容嘅理論基準名次就係 4.5 名。
              </li>
              <li>
                • <strong className="text-white">平滑權重 m = 500</strong>：相當於我哋先假設每套陣容都已經打過 500 場「平均 4.5 名」嘅測試局。
              </li>
              <li>
                • <strong className="text-white">實際效果</strong>：若場數只有 30 場（遠少過 500），修正名次會被大幅拉回{" "}
                <code className="rounded bg-slate-800 px-1 py-0.5">4.48</code>（懲罰證據不足）；若場數有 12,000 場（遠多過 500），先驗影響極微，修正名次幾乎維持真實實力！
              </li>
            </ul>
          </section>

          {/* 主題 2：四象限散點圖 */}
          <section className="rounded-xl border border-amber-500/25 bg-slate-900/70 p-5">
            <div className="mb-2.5 flex items-center gap-2 text-amber-300">
              <Compass className="h-4 w-4 shrink-0" />
              <h3 className="text-base font-semibold">
                2. 點樣解讀「穩分 vs 吃雞」四象限散點圖？
              </h3>
            </div>
            <p className="mb-3">
              散點圖以全場陣容嘅<strong>前四率中位數（X 軸分割線）</strong>與<strong>吃雞率中位數（Y 軸分割線）</strong>劃分為四個戰術象限（用中位數比平均數更唔怕被極端冷門陣拉偏），而<strong>氣泡越大代表場數越多（數據越可信）</strong>：
            </p>
            <div className="grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2">
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/25 p-3">
                <div className="font-semibold text-emerald-300">
                  👑 右上：版本答案（高前四 + 高吃雞）
                </div>
                <p className="mt-1 text-slate-300">
                  下限穩、上限高！既容易入前四保分，大成後亦有極強登頂實力，係當前 Patch 首選上分陣。
                </p>
              </div>
              <div className="rounded-lg border border-sky-500/30 bg-sky-950/25 p-3">
                <div className="font-semibold text-sky-300">
                  🛡️ 右下：穩分爛分王（高前四 + 低吃雞）
                </div>
                <p className="mt-1 text-slate-300">
                  前中期戰力強、極少老七老八，但後期上限唔夠九五陣打。適合逆風局保名次或求穩爬分。
                </p>
              </div>
              <div className="rounded-lg border border-amber-500/30 bg-amber-950/25 p-3">
                <div className="font-semibold text-amber-300">
                  🎲 左上：高風險高回報（低前四 + 高吃雞）
                </div>
                <p className="mt-1 text-slate-300">
                  典型「不胡老八、胡了吃雞」嘅高費營運陣或收菜陣。只建議經濟開局極好或有專屬海克斯時玩。
                </p>
              </div>
              <div className="rounded-lg border border-rose-500/30 bg-rose-950/25 p-3">
                <div className="font-semibold text-rose-300">
                  ⚠️ 左下：版本陷阱（低前四 + 低吃雞）
                </div>
                <p className="mt-1 text-slate-300">
                  難入前四又難吃雞。就算氣泡好大（好多人玩），往往只係慣性熱門但數值已被削弱嘅陷阱。
                </p>
              </div>
            </div>
          </section>

          {/* 主題 3：Min-Max 標準化與動態權重 */}
          <section className="rounded-xl border border-indigo-500/25 bg-slate-900/70 p-5">
            <div className="mb-2.5 flex items-center gap-2 text-indigo-300">
              <Sliders className="h-4 w-4 shrink-0" />
              <h3 className="text-base font-semibold">
                3. 點解要做 Min-Max 標準化（0–100 分）？
              </h3>
            </div>
            <p className="mb-2 text-xs text-slate-300">
              「修正名次（約 4.0~5.2）」、「前四率（約 40~60%）」同「吃雞率（約 5~23%）」唔單止數值範圍唔同，而且名次係<strong>越細越好</strong>、比率係<strong>越大越好</strong>，直接乘權重相加會令數值大嘅指標完全主導結果。
            </p>
            <p className="text-xs text-slate-300">
              透過 <strong>Min-Max Scaling</strong>，我哋將當日表現最好嘅陣容映射為{" "}
              <code className="rounded bg-slate-800 px-1 py-0.5">100 分</code>、最弱映射為{" "}
              <code className="rounded bg-slate-800 px-1 py-0.5">0 分</code>（其中名次採用反向公式{" "}
              <code className="rounded bg-slate-800 px-1 py-0.5">(Max - X) / (Max - Min)</code>）。三個分數處於同一起跑線後，你拖動滑桿調整權重就能精準反映你嘅個人打法偏好！
            </p>
          </section>

          {/* 主題 4：多版本快照對比 Delta */}
          <section className="rounded-xl border border-slate-700 bg-slate-900/70 p-5">
            <div className="mb-2 flex items-center gap-2 text-emerald-300">
              <TrendingUp className="h-4 w-4 shrink-0" />
              <h3 className="text-base font-semibold">
                4. 多版本對比（Snapshot Diff）嘅正負號點睇？
              </h3>
            </div>
            <p className="text-xs text-slate-300">
              每次你執行更新腳本，SQLite 都會按日期保存快照。當累積兩日或以上數據時，系統會自動計算{" "}
              <code className="rounded bg-slate-800 px-1 py-0.5">Delta = 今日名次 - 前次名次</code>。記住戰棋名次越細越強：若{" "}
              <span className="font-semibold text-emerald-400">Delta 為負數（如 ▲ -0.18）</span>{" "}
              代表平均名次進步咗 0.18 名（環境崛起）；若{" "}
              <span className="font-semibold text-rose-400">Delta 為正數（如 ▼ +0.22）</span>{" "}
              則代表名次退步（環境受壓或同行過多）。
            </p>
          </section>

          {/* 主題 5：混淆變數與階層式裝備貝氏平滑 */}
          <section className="rounded-xl border border-purple-500/25 bg-slate-900/70 p-5">
            <div className="mb-2 flex items-center gap-2 text-purple-300">
              <Scale className="h-4 w-4 shrink-0" />
              <h3 className="text-base font-semibold">
                5. 進階實戰：消除「轉職混淆變數」與「階層式裝備貝氏平滑」
              </h3>
            </div>
            <ul className="space-y-2 text-xs text-slate-300">
              <li>
                • <strong className="text-white">消除轉職混淆變數（Confounding Variable）</strong>：好多陣容整體平均名次好靚（例如 4.08），其實係因為混入咗 25% 拿到轉職紋章（名次 3.52）嘅大胡局！開啟「🚫 排除轉職虛高（只睇無轉職裸陣）」開關後，系統會改用{" "}
                <code className="rounded bg-slate-800 px-1 py-0.5">adj_place_no_spat</code>{" "}
                重新評分，避免你冇轉職都硬玩高依賴度陣容。
              </li>
              <li>
                • <strong className="text-white">階層式貝氏收縮（Hierarchical Prior）</strong>：評估一套 T0 陣容（基準名次 4.08）入面主 C 某件裝好唔好時，先驗基準唔應該係全服 4.5，而係<strong>該陣容自身嘅 4.08 名</strong>！咁先可以準確過濾得十幾場嘅冷門裝備雜訊。
              </li>
              <li>
                • <strong className="text-white">分層標準化（Stratified Scaling）</strong>：喺全服裝備反查器入面，光明裝同神器天生強度遠高於普通合成裝，因此系統將「合成成裝、奧恩神器、光明裝、轉職紋章」各自獨立做 0–100 分標準化，幫你喺同類鐵砧選秀中做最公平嘅比較！
              </li>
            </ul>
          </section>

          {/* 主題 6：波動標準差 (σ) 與尋寶散點圖 */}
          <section className="rounded-xl border border-emerald-500/25 bg-slate-900/70 p-5">
            <div className="mb-2 flex items-center gap-2 text-emerald-300">
              <Compass className="h-4 w-4 shrink-0" />
              <h3 className="text-base font-semibold">
                6. 進階統計：波動標準差（σ）與「冷門上分密碼」尋寶視角
              </h3>
            </div>
            <ul className="space-y-2 text-xs text-slate-300">
              <li>
                • <strong className="text-white">點解平均名次一樣，手感可以差天共地？（標準差 σ）</strong>：如果 1–8 名完全隨機出現，理論標準差約為 <code className="rounded bg-slate-800 px-1 py-0.5">2.29</code>。若某陣容 <strong className="text-emerald-300">σ ≤ 2.15（極穩）</strong>，代表名次高度集中在第 2–5 名、極少爆死老八；若 <strong className="text-amber-300">σ ≥ 2.32（高波動）</strong>，代表屬於「唔係食雞就老七老八」嘅兩極賭命陣！點擊任意陣容即可睇 1–8 名完整直方圖。
              </li>
              <li>
                • <strong className="text-white">尋寶散點圖（擁擠度 vs 貝氏強度）</strong>：切換散點圖右上角「💎 尋寶」按鈕，X 軸改為每局出場率（越左越無人搶）、Y 軸為貝氏修正名次（越上越強），<strong className="text-emerald-300">左上角象限</strong>就係當前環境最值博嘅「高強度＋低同行」偷分密碼！
              </li>
            </ul>
          </section>
        </div>

        {/* 底部按鈕 */}
        <div className="border-t border-slate-800 bg-[#11192c] px-6 py-3.5 text-right">
          <button
            onClick={onClose}
            className="rounded-lg bg-cyan-500 px-5 py-2 text-sm font-semibold text-slate-950 transition hover:bg-cyan-400"
          >
            明白晒，開始分析 Meta！
          </button>
        </div>
      </div>
    </div>
  );
}
