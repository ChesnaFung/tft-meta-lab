import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "TFT Meta Lab — 聯盟戰棋本地數據二次分析實驗室",
  description:
    "結合貝氏平滑修正、動態權重評分與四象限散點圖的聯盟戰棋本地 Data Science 分析儀表板",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="zh-Hant" className="dark">
      <body className="min-h-screen bg-[#090d16] text-slate-100 antialiased selection:bg-cyan-500/30 selection:text-cyan-200">
        {children}
      </body>
    </html>
  );
}
