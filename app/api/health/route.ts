import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

// Never cached — a cached health check is not a health check.
export const dynamic = "force-dynamic";
export const maxDuration = 20;

/**
 * Liveness probe for the uptime monitor.
 *
 * It does real work rather than returning a constant: it touches Postgres,
 * which is what actually breaks. That has a second purpose — Supabase pauses
 * free projects after about a week of inactivity, and a paused project is how
 * this app went quietly dead once before. A scheduled ping here keeps the
 * database warm as a side effect of checking it.
 *
 * Deliberately does NOT call Gemini or Groq: those have daily free-tier quotas
 * and a monitor must not spend them. Their configuration is checked, not used.
 */
export async function GET() {
  const startedAt = Date.now();
  const checks: Record<string, string> = {};
  let ok = true;

  // database — a trivial read that still proves the connection works
  try {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase
      .from("rooms")
      .select("id", { count: "exact", head: true })
      .limit(1);
    if (error) throw new Error(error.message);
    checks.database = "ok";
  } catch (err) {
    ok = false;
    checks.database = `fail: ${
      err instanceof Error ? err.message.slice(0, 120) : "unknown"
    }`;
  }

  // AI providers — presence only, so the probe costs no quota
  const gemini = Boolean(process.env.GEMINI_API_KEY);
  const groq = Boolean(process.env.GROQ_API_KEY);
  checks.ai = gemini && groq
    ? "ok: primary + fallback configured"
    : gemini || groq
      ? "degraded: only one provider configured"
      : "fail: no AI provider configured";
  if (!gemini && !groq) ok = false;

  return NextResponse.json(
    {
      status: ok ? "ok" : "fail",
      checks,
      latency_ms: Date.now() - startedAt,
      checked_at: new Date().toISOString(),
    },
    {
      status: ok ? 200 : 503,
      headers: { "Cache-Control": "no-store, max-age=0" },
    }
  );
}
