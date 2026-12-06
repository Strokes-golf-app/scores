// Supabase Edge Function: enrich-gps-course
// Loads a saved public.courses row, conservatively matches it to OpenGolfAPI,
// reuses search-course/import-course, and links the GPS row only on a
// high-confidence match. GPS failures never invalidate scorecard course saves.

const DEFAULT_ALLOWED_ORIGINS = [
  "https://app.example.com",
  "https://strokes-golf.vercel.app",
  "https://strokes-golf.app",
  "https://www.strokes-golf.app",
  "http://localhost:3000",
  "http://localhost:8000",
  "capacitor://localhost"
];

function getDenoEnv() {
  return (globalThis as any).Deno?.env;
}

function normalize(value: unknown): string {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const US_STATE_CODES: Record<string, string> = {
  alabama: "AL", alaska: "AK", arizona: "AZ", arkansas: "AR", california: "CA",
  colorado: "CO", connecticut: "CT", delaware: "DE", florida: "FL", georgia: "GA",
  hawaii: "HI", idaho: "ID", illinois: "IL", indiana: "IN", iowa: "IA",
  kansas: "KS", kentucky: "KY", louisiana: "LA", maine: "ME", maryland: "MD",
  massachusetts: "MA", michigan: "MI", minnesota: "MN", mississippi: "MS",
  missouri: "MO", montana: "MT", nebraska: "NE", nevada: "NV",
  "new hampshire": "NH", "new jersey": "NJ", "new mexico": "NM", "new york": "NY",
  "north carolina": "NC", "north dakota": "ND", ohio: "OH", oklahoma: "OK",
  oregon: "OR", pennsylvania: "PA", "rhode island": "RI", "south carolina": "SC",
  "south dakota": "SD", tennessee: "TN", texas: "TX", utah: "UT", vermont: "VT",
  virginia: "VA", washington: "WA", "west virginia": "WV", wisconsin: "WI", wyoming: "WY",
  "district of columbia": "DC"
};

function normalizeState(value: unknown): string {
  const normalized = normalize(value);
  return US_STATE_CODES[normalized] || normalized.toUpperCase();
}

export function evaluateGpsMatch(course: Record<string, unknown>, results: unknown): {
  status: "linked_candidate" | "no_match" | "ambiguous";
  candidate: Record<string, unknown> | null;
  candidates: Record<string, unknown>[];
} {
  const courseName = normalize(course.name);
  if (!courseName) return { status: "no_match", candidate: null, candidates: [] };

  const locationParts = String(course.location || "")
    .split(",")
    .map(normalize)
    .filter(Boolean);
  if (locationParts.length < 2) {
    return { status: "no_match", candidate: null, candidates: [] };
  }

  const city = locationParts[0];
  const lastPart = locationParts[locationParts.length - 1];
  const countryCodes: Record<string, string> = {
    "united states": "US", usa: "US", "united kingdom": "GB", uk: "GB",
    england: "GB", scotland: "GB", wales: "GB", ireland: "IE",
    canada: "CA", australia: "AU", "new zealand": "NZ", "south africa": "ZA",
    spain: "ES", france: "FR", germany: "DE", italy: "IT", portugal: "PT",
    japan: "JP", mexico: "MX"
  };
  const isCountry = Object.prototype.hasOwnProperty.call(countryCodes, lastPart);
  const countryIso = isCountry ? countryCodes[lastPart] : null;
  const state = isCountry ? null : normalizeState(lastPart);
  const region = locationParts.length >= 3 ? normalizeState(locationParts[1]) : null;
  const list = Array.isArray(results) ? results : [];
  const exact: Record<string, unknown>[] = [];

  for (const raw of list) {
    if (!raw || typeof raw !== "object") continue;
    const candidate = raw as Record<string, unknown>;
    const externalId = candidate.externalId || candidate.external_id || candidate.id;
    if (typeof externalId !== "string" || !externalId) continue;

    const candidateNames = [normalize(candidate.courseName), normalize(candidate.course_name), normalize(candidate.clubName), normalize(candidate.club_name)]
      .filter(Boolean);
    if (!candidateNames.includes(courseName)) continue;

    const candidateCity = normalize(candidate.city);
    const candidateState = normalizeState(candidate.state);
    const candidateCountry = normalize(candidate.countryIso || candidate.country_iso);
    if (!candidateCity || candidateCity !== city) continue;

    if (countryIso) {
      if (candidateCountry !== countryIso.toLowerCase()) continue;
      if (region && candidateState !== region) continue;
    } else {
      if (!candidateState || candidateState !== state) continue;
      if (region && candidateState !== region) continue;
    }

    exact.push(candidate);
  }

  const unique = new Map<string, Record<string, unknown>>();
  exact.forEach((candidate) => {
    const id = String(candidate.externalId || candidate.external_id || candidate.id);
    unique.set(id, candidate);
  });
  const candidates = Array.from(unique.values());
  if (candidates.length === 1) {
    return { status: "linked_candidate", candidate: candidates[0], candidates };
  }
  if (candidates.length > 1) {
    return { status: "ambiguous", candidate: null, candidates };
  }
  return { status: "no_match", candidate: null, candidates: [] };
}

export function getAllowedOrigins(): string[] {
  const env = getDenoEnv();
  return [...new Set([
    ...DEFAULT_ALLOWED_ORIGINS,
    env?.get("APP_ORIGIN"),
    env?.get("SITE_URL"),
    env?.get("WEBAPP_URL"),
    env?.get("VERCEL_URL") ? `https://${env.get("VERCEL_URL")}` : null,
    env?.get("SUPABASE_URL")
  ].filter(Boolean) as string[])];
}

export function buildCorsHeaders(requestOrigin?: string | null): Record<string, string> {
  const allowed = getAllowedOrigins();
  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin"
  };
  if (requestOrigin && allowed.includes(requestOrigin)) {
    headers["Access-Control-Allow-Origin"] = requestOrigin;
  }
  return headers;
}

async function authenticate(req: Request, supabaseUrl: string, anonKey: string): Promise<boolean> {
  const token = req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  if (!token) return false;
  const serviceRoleKey = getDenoEnv()?.get("SUPABASE_SERVICE_ROLE_KEY");
  if (serviceRoleKey && token === serviceRoleKey) return true;
  try {
    const response = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: { Authorization: `Bearer ${token}`, apikey: anonKey, Accept: "application/json" },
      signal: AbortSignal.timeout(8000)
    });
    return response.ok;
  } catch {
    return false;
  }
}

async function restRequest(
  supabaseUrl: string,
  serviceRoleKey: string,
  path: string,
  method = "GET",
  body?: unknown,
  extraHeaders?: Record<string, string>
): Promise<{ ok: boolean; status: number; data: unknown }> {
  const response = await fetch(`${supabaseUrl}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
      "Content-Type": "application/json",
      Accept: "application/json",
      ...(extraHeaders || {})
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15000)
  });
  let data: unknown = null;
  const text = await response.text();
  if (text) {
    try { data = JSON.parse(text); } catch { data = text; }
  }
  return { ok: response.ok, status: response.status, data };
}

async function functionRequest(
  supabaseUrl: string,
  anonKey: string,
  authorization: string,
  name: string,
  body: Record<string, unknown>
): Promise<{ ok: boolean; status: number; data: Record<string, unknown> | null }> {
  try {
    const response = await fetch(`${supabaseUrl}/functions/v1/${name}`, {
      method: "POST",
      headers: {
        apikey: anonKey,
        Authorization: authorization,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000)
    });
    let data: Record<string, unknown> | null = null;
    try { data = await response.json(); } catch { data = null; }
    return { ok: response.ok, status: response.status, data };
  } catch (err) {
    return { ok: false, status: 502, data: { error: "network_failure", detail: String(err) } };
  }
}

async function saveStatus(
  supabaseUrl: string,
  serviceRoleKey: string,
  status: Record<string, unknown>
) {
  const courseId = String(status.course_id || "");
  const existing = await restRequest(
    supabaseUrl, serviceRoleKey,
    `course_gps_enrichment?course_id=eq.${encodeURIComponent(courseId)}&select=attempt_count`
  );
  if (!existing.ok) throw new Error(`gps_enrichment_status_read_failed:${existing.status}`);
  const previous = Array.isArray(existing.data) && existing.data[0]
    ? Number((existing.data[0] as Record<string, unknown>).attempt_count || 0) : 0;
  const terminal = ["linked", "no_match", "ambiguous"].includes(String(status.status));
  const isPending = status.status === "pending";
  const attemptCount = isPending ? previous : previous + 1;
  const retryable = ["retryable_failure", "partial"].includes(String(status.status));
  const maxAttempts = 6;
  const delayMinutes = Math.min(24 * 60, 15 * (2 ** Math.max(0, attemptCount - 1)));
  const payload = {
    ...status,
    attempt_count: attemptCount,
    next_retry_at: terminal || (!retryable && !isPending) || attemptCount >= maxAttempts
      ? null
      : new Date(Date.now() + (isPending ? 5 : delayMinutes) * 60 * 1000).toISOString(),
    last_error_code: retryable && attemptCount >= maxAttempts
      ? "max_retries_reached"
      : (status.last_error_code ?? null)
  };
  const result = await restRequest(
    supabaseUrl,
    serviceRoleKey,
    "course_gps_enrichment?on_conflict=course_id",
    "POST",
    payload,
    { Prefer: "resolution=merge-duplicates,return=minimal" }
  );
  if (!result.ok) throw new Error(`gps_enrichment_status_write_failed:${result.status}`);
}

function candidateEvidence(course: Record<string, unknown>, candidates: Record<string, unknown>[]) {
  return candidates.map((candidate) => ({
    externalId: candidate.externalId || candidate.external_id || candidate.id,
    courseName: candidate.courseName || candidate.course_name || null,
    clubName: candidate.clubName || candidate.club_name || null,
    city: candidate.city || null,
    state: candidate.state || null,
    countryIso: candidate.countryIso || candidate.country_iso || null
  }));
}

function jsonResponse(body: Record<string, unknown>, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, "Content-Type": "application/json" }
  });
}

const denoRuntime = (globalThis as any).Deno;
if (denoRuntime && typeof denoRuntime.serve === "function") {
  denoRuntime.serve(async (req: Request) => {
    const headers = buildCorsHeaders(req.headers.get("origin"));
    if (req.method === "OPTIONS") return new Response("ok", { headers });

    try {
      const supabaseUrl = getDenoEnv()?.get("SUPABASE_URL")?.replace(/\/+$/, "");
      const anonKey = getDenoEnv()?.get("SUPABASE_ANON_KEY") ?? getDenoEnv()?.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
      const serviceRoleKey = getDenoEnv()?.get("SUPABASE_SERVICE_ROLE_KEY");
      if (!supabaseUrl || !anonKey || !serviceRoleKey) {
        return jsonResponse({ status: "retryable_failure", error: "server_configuration" }, 500, headers);
      }
      if (!(await authenticate(req, supabaseUrl, anonKey))) {
        return jsonResponse({ status: "retryable_failure", error: "unauthorized" }, 401, headers);
      }

      let body: Record<string, unknown> = {};
      try { body = await req.json(); } catch { body = {}; }
      const courseId = typeof body.courseId === "string" ? body.courseId.trim() : "";
      if (!courseId) return jsonResponse({ status: "retryable_failure", error: "invalid_course_id" }, 400, headers);

      const courseResponse = await restRequest(
        supabaseUrl, serviceRoleKey,
        `courses?id=eq.${encodeURIComponent(courseId)}&select=id,name,location`
      );
      const courseRows = Array.isArray(courseResponse.data) ? courseResponse.data : [];
      if (!courseResponse.ok || courseRows.length !== 1) {
        return jsonResponse({ status: "retryable_failure", error: "course_read_failure" }, 422, headers);
      }
      const course = courseRows[0] as Record<string, unknown>;

      const existingLinks = await restRequest(
        supabaseUrl, serviceRoleKey,
        `golf_courses?linked_course_id=eq.${encodeURIComponent(courseId)}&select=id,external_id,lat,lng`
      );
      if (existingLinks.ok && Array.isArray(existingLinks.data) && existingLinks.data.length > 0) {
        await saveStatus(supabaseUrl, serviceRoleKey, {
          course_id: courseId,
          status: "linked",
          external_id: (existingLinks.data[0] as Record<string, unknown>).external_id,
          attempt_count: 1,
          last_attempt_at: new Date().toISOString(),
          next_retry_at: null,
          last_error_code: null,
          candidate_evidence: [],
          updated_at: new Date().toISOString()
        });
        return jsonResponse({ status: "linked", courseId, alreadyLinked: true }, 200, headers);
      }

      await saveStatus(supabaseUrl, serviceRoleKey, {
        course_id: courseId,
        status: "pending",
        attempt_count: 1,
        last_attempt_at: new Date().toISOString(),
        next_retry_at: null,
        last_error_code: null,
        candidate_evidence: [],
        updated_at: new Date().toISOString()
      });

      const locationParts = String(course.location || "").split(",").map((part) => part.trim()).filter(Boolean);
      const lastLocationPart = normalize(locationParts[locationParts.length - 1] || "");
      const countryNames = new Set([
        "united states", "usa", "united kingdom", "uk", "england", "scotland",
        "wales", "ireland", "canada", "australia", "new zealand", "south africa",
        "spain", "france", "germany", "italy", "portugal", "japan", "mexico"
      ]);
      const state = locationParts.length > 1 && !countryNames.has(lastLocationPart)
        ? locationParts[locationParts.length - 1]
        : null;
      const search = await functionRequest(
        supabaseUrl,
        anonKey,
        req.headers.get("authorization") || "",
        "search-course",
        { query: String(course.name || ""), ...(state ? { state } : {}) }
      );
      if (!search.ok || search.data?.error) {
        await saveStatus(supabaseUrl, serviceRoleKey, {
          course_id: courseId,
          status: "retryable_failure",
          attempt_count: 1,
          last_attempt_at: new Date().toISOString(),
          next_retry_at: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
          last_error_code: "search_failure",
          candidate_evidence: [],
          updated_at: new Date().toISOString()
        });
        return jsonResponse({ status: "retryable_failure", error: "search_failure", courseId }, 200, headers);
      }

      const results = Array.isArray(search.data?.results) ? search.data.results : [];
      const match = evaluateGpsMatch(course, results);
      if (match.status === "no_match") {
        await saveStatus(supabaseUrl, serviceRoleKey, {
          course_id: courseId,
          status: "no_match",
          attempt_count: 1,
          last_attempt_at: new Date().toISOString(),
          next_retry_at: null,
          last_error_code: null,
          candidate_evidence: [],
          updated_at: new Date().toISOString()
        });
        return jsonResponse({ status: "no_match", courseId }, 200, headers);
      }
      if (match.status === "ambiguous") {
        await saveStatus(supabaseUrl, serviceRoleKey, {
          course_id: courseId,
          status: "ambiguous",
          attempt_count: 1,
          last_attempt_at: new Date().toISOString(),
          next_retry_at: null,
          last_error_code: null,
          candidate_evidence: candidateEvidence(course, match.candidates),
          updated_at: new Date().toISOString()
        });
        return jsonResponse({ status: "ambiguous", courseId }, 200, headers);
      }

      const candidate = match.candidate!;
      const externalId = String(candidate.externalId || candidate.external_id || candidate.id);
      const imported = await functionRequest(
        supabaseUrl,
        anonKey,
        req.headers.get("authorization") || "",
        "import-course",
        { externalId }
      );
      if (!imported.ok || !imported.data?.course) {
        await saveStatus(supabaseUrl, serviceRoleKey, {
          course_id: courseId,
          status: "retryable_failure",
          external_id: externalId,
          attempt_count: 1,
          last_attempt_at: new Date().toISOString(),
          next_retry_at: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
          last_error_code: "import_failure",
          candidate_evidence: candidateEvidence(course, [candidate]),
          updated_at: new Date().toISOString()
        });
        return jsonResponse({ status: "retryable_failure", error: "import_failure", courseId, externalId }, 200, headers);
      }

      if (imported.data.featuresImported !== true) {
        await saveStatus(supabaseUrl, serviceRoleKey, {
          course_id: courseId,
          status: "partial",
          external_id: externalId,
          attempt_count: 1,
          last_attempt_at: new Date().toISOString(),
          next_retry_at: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
          last_error_code: "features_unavailable",
          candidate_evidence: candidateEvidence(course, [candidate]),
          updated_at: new Date().toISOString()
        });
        return jsonResponse({ status: "partial", courseId, externalId }, 200, headers);
      }

      const gpsRows = await restRequest(
        supabaseUrl, serviceRoleKey,
        `golf_courses?external_id=eq.${encodeURIComponent(externalId)}&select=id,external_id,linked_course_id,lat,lng`
      );
      const gpsRow = Array.isArray(gpsRows.data) ? gpsRows.data[0] as Record<string, unknown> : null;
      if (!gpsRow) {
        await saveStatus(supabaseUrl, serviceRoleKey, {
          course_id: courseId,
          status: "retryable_failure",
          external_id: externalId,
          attempt_count: 1,
          last_attempt_at: new Date().toISOString(),
          next_retry_at: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
          last_error_code: "gps_row_missing",
          candidate_evidence: candidateEvidence(course, [candidate]),
          updated_at: new Date().toISOString()
        });
        return jsonResponse({ status: "retryable_failure", error: "gps_row_missing", courseId, externalId }, 200, headers);
      }
      if (gpsRow.linked_course_id && String(gpsRow.linked_course_id) !== courseId) {
        await saveStatus(supabaseUrl, serviceRoleKey, {
          course_id: courseId,
          status: "ambiguous",
          external_id: externalId,
          attempt_count: 1,
          last_attempt_at: new Date().toISOString(),
          next_retry_at: null,
          last_error_code: "existing_link_conflict",
          candidate_evidence: candidateEvidence(course, [candidate]),
          updated_at: new Date().toISOString()
        });
        return jsonResponse({ status: "ambiguous", error: "existing_link_conflict", courseId, externalId }, 200, headers);
      }
      if (typeof gpsRow.lat !== "number" || typeof gpsRow.lng !== "number") {
        await saveStatus(supabaseUrl, serviceRoleKey, {
          course_id: courseId,
          status: "partial",
          external_id: externalId,
          attempt_count: 1,
          last_attempt_at: new Date().toISOString(),
          next_retry_at: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
          last_error_code: "missing_coordinates",
          candidate_evidence: candidateEvidence(course, [candidate]),
          updated_at: new Date().toISOString()
        });
        return jsonResponse({ status: "partial", courseId, externalId }, 200, headers);
      }

      const linked = await restRequest(
        supabaseUrl, serviceRoleKey,
        `golf_courses?id=eq.${encodeURIComponent(String(gpsRow.id))}&linked_course_id=is.null`,
        "PATCH",
        { linked_course_id: courseId },
        { Prefer: "return=representation" }
      );
      if (!linked.ok || !Array.isArray(linked.data) || linked.data.length !== 1) {
        await saveStatus(supabaseUrl, serviceRoleKey, {
          course_id: courseId,
          status: "retryable_failure",
          external_id: externalId,
          attempt_count: 1,
          last_attempt_at: new Date().toISOString(),
          next_retry_at: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
          last_error_code: "link_update_failure",
          candidate_evidence: candidateEvidence(course, [candidate]),
          updated_at: new Date().toISOString()
        });
        return jsonResponse({ status: "retryable_failure", error: "link_update_failure", courseId, externalId }, 200, headers);
      }

      await saveStatus(supabaseUrl, serviceRoleKey, {
        course_id: courseId,
        status: "linked",
        external_id: externalId,
        attempt_count: 1,
        last_attempt_at: new Date().toISOString(),
        next_retry_at: null,
        last_error_code: null,
        candidate_evidence: candidateEvidence(course, [candidate]),
        updated_at: new Date().toISOString()
      });
      return jsonResponse({ status: "linked", courseId, externalId }, 200, headers);
    } catch (err) {
      return jsonResponse({ status: "retryable_failure", error: "unexpected_server_error", detail: String(err) }, 500, headers);
    }
  });
}
