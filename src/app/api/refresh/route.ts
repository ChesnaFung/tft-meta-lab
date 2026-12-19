import { NextResponse } from "next/server";
import { execFile } from "child_process";
import path from "path";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const IS_VERCEL = Boolean(process.env.VERCEL);

interface GitHubWorkflowRun {
  id: number;
  status: string | null;
  conclusion: string | null;
  html_url: string;
  created_at: string;
  updated_at: string;
}

function getGitHubConfig() {
  const token = (process.env.GITHUB_TOKEN || "").trim();
  const owner = (
    process.env.GITHUB_OWNER ||
    process.env.VERCEL_GIT_REPO_OWNER ||
    "ChesnaFung"
  ).trim();
  const repo = (
    process.env.GITHUB_REPO ||
    process.env.VERCEL_GIT_REPO_SLUG ||
    "tft-meta-lab"
  ).trim();
  const workflowFile = (
    process.env.GITHUB_WORKFLOW_FILE || "update-meta.yml"
  ).trim();
  const ref = (
    process.env.GITHUB_REF ||
    process.env.VERCEL_GIT_COMMIT_REF ||
    "main"
  ).trim();

  const actionsUrl = `https://github.com/${owner}/${repo}/actions/workflows/${workflowFile}`;
  return { token, owner, repo, workflowFile, ref, actionsUrl };
}

function buildGitHubHeaders(token: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "tft-meta-lab",
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function fetchLatestWorkflowRun(
  owner: string,
  repo: string,
  workflowFile: string,
  token: string
): Promise<GitHubWorkflowRun | null> {
  try {
    const res = await fetch(
      `https://api.github.com/repos/${owner}/${repo}/actions/workflows/${encodeURIComponent(
        workflowFile
      )}/runs?per_page=1`,
      {
        headers: buildGitHubHeaders(token),
        cache: "no-store",
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { workflow_runs?: GitHubWorkflowRun[] };
    return data.workflow_runs?.[0] ?? null;
  } catch {
    return null;
  }
}

export async function GET() {
  const { token, owner, repo, workflowFile, actionsUrl } = getGitHubConfig();

  if (!IS_VERCEL) {
    return NextResponse.json({
      ok: true,
      mode: "local",
      isVercel: false,
      configured: true,
      actionsUrl,
      latestRun: null,
    });
  }

  const latestRun = await fetchLatestWorkflowRun(
    owner,
    repo,
    workflowFile,
    token
  );

  return NextResponse.json({
    ok: true,
    mode: "github_actions",
    isVercel: true,
    configured: Boolean(token),
    actionsUrl,
    latestRun: latestRun
      ? {
          id: latestRun.id,
          status: latestRun.status,
          conclusion: latestRun.conclusion,
          htmlUrl: latestRun.html_url,
          createdAt: latestRun.created_at,
          updatedAt: latestRun.updated_at,
        }
      : null,
  });
}

export async function POST() {
  if (IS_VERCEL) {
    const { token, owner, repo, workflowFile, ref, actionsUrl } =
      getGitHubConfig();

    if (!token) {
      return NextResponse.json(
        {
          ok: false,
          mode: "github_actions",
          needsToken: true,
          actionsUrl,
          error:
            "尚未在 Vercel 設定 GITHUB_TOKEN 環境變數，無法由網頁直接觸發雲端更新。請至 Vercel 專案 Settings → Environment Variables 新增具 Actions (Read and write) 權限的 GITHUB_TOKEN，或先點擊右側連結前往 GitHub Actions 手動執行。",
        },
        { status: 400 }
      );
    }

    // 若已經有排隊中或執行中的更新任務，直接回報避免重複觸發
    const latestRun = await fetchLatestWorkflowRun(
      owner,
      repo,
      workflowFile,
      token
    );
    if (
      latestRun &&
      (latestRun.status === "queued" ||
        latestRun.status === "in_progress" ||
        latestRun.status === "waiting")
    ) {
      return NextResponse.json({
        ok: true,
        mode: "github_actions",
        alreadyRunning: true,
        actionsUrl,
        runUrl: latestRun.html_url,
        runStatus: latestRun.status,
        message:
          "GitHub Actions 雲端更新任務已在排隊／執行中！完成後將自動推送最新數據並觸發 Vercel 重新部署（約 1–2 分鐘）。",
      });
    }

    try {
      const dispatchRes = await fetch(
        `https://api.github.com/repos/${owner}/${repo}/actions/workflows/${encodeURIComponent(
          workflowFile
        )}/dispatches`,
        {
          method: "POST",
          headers: {
            ...buildGitHubHeaders(token),
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ ref }),
          cache: "no-store",
        }
      );

      if (!dispatchRes.ok) {
        const detail = await dispatchRes.text().catch(() => "");
        let friendlyError = `觸發 GitHub Actions 失敗（HTTP ${dispatchRes.status}）`;
        if (dispatchRes.status === 401 || dispatchRes.status === 403) {
          friendlyError =
            "GITHUB_TOKEN 權限不足或已過期，請確認 Token 已開啟該 Repo 的 Actions: Read and write（或 classic token 的 workflow）權限。";
        } else if (dispatchRes.status === 404) {
          friendlyError = `找不到工作流 ${owner}/${repo}@${ref} 的 ${workflowFile}，請確認分支與檔名是否正確。`;
        }
        return NextResponse.json(
          {
            ok: false,
            mode: "github_actions",
            actionsUrl,
            error: friendlyError,
            detail: detail.slice(0, 300),
          },
          { status: dispatchRes.status >= 400 && dispatchRes.status < 500 ? dispatchRes.status : 502 }
        );
      }

      return NextResponse.json({
        ok: true,
        mode: "github_actions",
        dispatched: true,
        actionsUrl,
        message:
          "🚀 已成功觸發 GitHub Actions 雲端抓取與重算任務！約 1–2 分鐘完成推送後，Vercel 會自動重新部署最新數據，稍後重新整理頁面即可查看。",
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "無法連線至 GitHub API";
      return NextResponse.json(
        {
          ok: false,
          mode: "github_actions",
          actionsUrl,
          error: `連線 GitHub Actions API 失敗：${msg}`,
        },
        { status: 502 }
      );
    }
  }

  const scriptPath = path.join(process.cwd(), "scripts", "update_all.py");

  return new Promise<NextResponse>((resolve) => {
    execFile(
      "python",
      [scriptPath],
      { cwd: process.cwd(), timeout: 90_000 },
      (error, stdout, stderr) => {
        if (error) {
          resolve(
            NextResponse.json(
              {
                ok: false,
                mode: "local",
                error: stderr || error.message || "執行更新腳本失敗",
                stdout,
              },
              { status: 500 }
            )
          );
          return;
        }
        resolve(
          NextResponse.json({
            ok: true,
            mode: "local",
            message: "已成功從 tactics.tools 抓取最新數據並更新 SQLite 數據庫！",
            stdout,
          })
        );
      }
    );
  });
}
