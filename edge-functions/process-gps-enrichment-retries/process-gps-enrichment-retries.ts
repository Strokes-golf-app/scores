// Supabase Edge Function: process-gps-enrichment-retries
// Invoke on a schedule with Authorization: Bearer <service-role-key>.
function getEnv() {
  return (globalThis as any).Deno?.env;
}

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" }
  });
}

const denoRuntime = (globalThis as any).Deno;
if (denoRuntime && typeof denoRuntime.serve === "function") {
  denoRuntime.serve(async (req: Request) => {
    if (req.method !== "POST") return jsonResponse({ error: "method_not_allowed" }, 405);

    const supabaseUrl = getEnv()?.get("SUPABASE_URL")?.replace(/\/+$/, "");
    const serviceRoleKey = getEnv()?.get("SUPABASE_SERVICE_ROLE_KEY");
    const anonKey = getEnv()?.get("SUPABASE_ANON_KEY") || serviceRoleKey;
        const workerSecret = getEnv()?.get("GPS_ENRICHMENT_WORKER_SECRET");
    const token = req.headers.get("x-gps-worker-secret")?.trim();

    if (!supabaseUrl || !serviceRoleKey || !anonKey || !workerSecret) {
      return jsonResponse({ error: "server_configuration" }, 500);
    }

    if (!token || token !== workerSecret) {
      return jsonResponse({ error: "unauthorized" }, 401);
    }
    try {
      const dueAt = new Date().toISOString();
      const query = new URLSearchParams({
        select: "course_id",
        status: "in.(pending,retryable_failure,partial)",
        next_retry_at: `lte.${dueAt}`,
        order: "next_retry_at.asc",
        limit: "75"
      });
      const dueResponse = await fetch(`${supabaseUrl}/rest/v1/course_gps_enrichment?${query}`, {
        headers: {
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
          Accept: "application/json"
        },
        signal: AbortSignal.timeout(10000)
      });
      if (!dueResponse.ok) return jsonResponse({ error: "queue_read_failed", status: dueResponse.status }, 502);
      const dueRows = await dueResponse.json();
      if (!Array.isArray(dueRows)) return jsonResponse({ error: "invalid_queue_response" }, 502);

      const results: Record<string, unknown>[] = [];
      for (const row of dueRows) {
        if (!row || typeof row.course_id !== "string") continue;
        try {
          const response = await fetch(`${supabaseUrl}/functions/v1/enrich-gps-course`, {
            method: "POST",
            headers: {
              apikey: serviceRoleKey,
              Authorization: `Bearer ${serviceRoleKey}`,
              "Content-Type": "application/json"
            },
            body: JSON.stringify({ courseId: row.course_id }),
            signal: AbortSignal.timeout(30000)
          });
          const payload = await response.json().catch(() => ({}));
          results.push({ courseId: row.course_id, httpStatus: response.status, result: payload });
        } catch (error) {
          results.push({ courseId: row.course_id, error: String(error) });
        }
      }
      return jsonResponse({ processed: results.length, results });
    } catch (error) {
      return jsonResponse({ error: "unexpected_server_error", detail: String(error) }, 500);
    }
  });
}
