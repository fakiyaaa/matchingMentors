/**
 * API Abstraction Layer
 *
 * ALL external API calls go through this module. Views and app.js never
 * call fetch() directly. This ensures:
 *  - Single place for auth header injection
 *  - Consistent error handling
 *  - Easy to swap base URLs or add retry logic
 *
 * Usage: const data = await API.get('/endpoint', { param: 'value' });
 */
const API = (() => {
  'use strict';

  // FILL IN: Your API base URL
  const BASE_URL = '';

  function getAuthHeaders() {
    // FILL IN: Return auth headers (e.g., { Authorization: 'Bearer ...' })
    return {};
  }

  async function get(endpoint, params = {}) {
    const url = new URL(BASE_URL + endpoint, window.location.href);
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null) url.searchParams.set(k, v);
    });
    const resp = await fetch(url, { headers: getAuthHeaders() });
    if (!resp.ok) throw new Error(`API ${resp.status}: ${resp.statusText}`);
    return resp.json();
  }

  async function post(endpoint, body = {}, contentType = 'application/json') {
    const headers = { ...getAuthHeaders() };
    let fetchBody;
    if (contentType === 'application/json') {
      headers['Content-Type'] = 'application/json';
      fetchBody = JSON.stringify(body);
    } else {
      headers['Content-Type'] = contentType;
      fetchBody = body;
    }
    const resp = await fetch(BASE_URL + endpoint, { method: 'POST', headers, body: fetchBody });
    if (!resp.ok) throw new Error(`API ${resp.status}: ${resp.statusText}`);
    return resp.json();
  }

  /**
   * Refresh JWT before hitting a Worker / Storage / Edge Function.
   * Auth-SDK auto-refresh only covers the SDK's own HTTP path;
   * external endpoints bypass it. Symptom of skipping: 401s on
   * Worker calls that look like generic backend bugs.
   * Same rule on iOS (refreshIfNeeded in APIClient) and Android
   * (SupabaseAuthInterceptor on the OkHttpClient).
   */
  async function refreshIfNeeded() {
    // FILL IN: check session expiry, call your auth refresh if needed
  }

  /* ---- Profiles and matches, in Supabase ----
   * Row-level security in supabase/schema.sql decides who reads what.
   * Everyone signs in with email and password; a coordinator is an
   * account whose email is in the coordinators table. */
  const SUPABASE_URL = 'https://eppxqrresmoqgxxvjfdm.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_0vhRxDqhj9j5W8TAVedttQ_z5_FIe1p';
  let client = null;

  function db() {
    if (!client) client = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
    return client;
  }

  function check({ data, error }) {
    if (error) throw new Error(error.message);
    return data;
  }

  const toProfile = (row) => ({ ...row.data, id: row.id, role: row.role, imported: row.imported });

  function toRow(profile) {
    const { id, role, imported, updatedAt, ...data } = profile;
    return { role, data, updated_at: new Date().toISOString() };
  }

  async function currentUser() {
    return (await db().auth.getSession()).data.session?.user || null;
  }

  async function listProfiles(role) {
    if (!(await currentUser())) return [];
    return check(await db().from('profiles').select('*').eq('role', role)).map(toProfile);
  }

  async function getMe() {
    const user = await currentUser();
    if (!user) return null;
    const row = check(await db().from('profiles').select('*').eq('user_id', user.id).maybeSingle());
    return row ? toProfile(row) : null;
  }

  async function saveProfile(profile) {
    const user = await currentUser();
    if (!user) throw new Error('Sign in first.');
    const row = { ...toRow(profile), user_id: user.id };
    return toProfile(check(await db().from('profiles').upsert(row, { onConflict: 'user_id' }).select().single()));
  }

  /** Adds or updates sign-ups by id (coordinator only). */
  async function importProfiles(profiles) {
    const rows = profiles.map((p) => ({ ...toRow(p), id: p.id, user_id: null, imported: true }));
    check(await db().from('profiles').upsert(rows, { onConflict: 'id' }));
  }

  async function listMatches() {
    if (!(await currentUser())) return [];
    return check(await db().from('matches').select('*'))
      .map((m) => ({ id: m.id, menteeId: m.mentee_id, mentorId: m.mentor_id, status: 'accepted' }));
  }

  /** The coordinator pairs a mentee with a mentor; the pair is final. */
  async function createMatch(menteeId, mentorId) {
    const { error } = await db().from('matches').insert({ mentee_id: menteeId, mentor_id: mentorId });
    if (error?.code === '23505') throw new Error('That mentee is already matched. Undo the match first.');
    if (error) throw new Error(error.message);
  }

  async function undoMatch(id) {
    check(await db().from('matches').delete().eq('id', id));
  }

  async function isCoordinator() {
    if (!(await currentUser())) return false;
    return check(await db().rpc('is_coordinator')) === true;
  }

  async function signIn(email, password) {
    check(await db().auth.signInWithPassword({ email, password }));
  }

  /** Returns false when the project still asks new accounts to confirm their email. */
  async function signUp(email, password) {
    return !!check(await db().auth.signUp({ email, password })).session;
  }

  async function signOut() {
    check(await db().auth.signOut());
  }

  return {
    get,
    post,
    getAuthHeaders,
    refreshIfNeeded,
    listProfiles,
    getMe,
    saveProfile,
    importProfiles,
    listMatches,
    createMatch,
    undoMatch,
    isCoordinator,
    currentUser,
    signIn,
    signUp,
    signOut,
  };
})();

/**
 * Cross-platform share — Web Share API with clipboard fallback.
 * Mirrors iOS `ShareLink` / Android `Intent.ACTION_SEND`. Single
 * helper so every "Share" affordance routes through the same code.
 */
async function shareTarget({ title, text, url }) {
  if (navigator.share) {
    try {
      await navigator.share({ title, text, url });
      return;
    } catch (e) {
      if (e.name === 'AbortError') return;   // user canceled, not an error
    }
  }
  await navigator.clipboard.writeText(url);
  // FILL IN: surface a toast ("Link copied to clipboard")
}
