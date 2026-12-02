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

  /* ---- Profiles and requests ----
   * Kept in this browser's storage until a shared backend exists; the
   * function signatures are the seam a backend replaces. */
  const STORE_KEY = 'mm_store_v1';
  let memoryStore = null;

  function emptyStore() { return { profiles: [], requests: [], meId: null }; }

  function readStore() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) { /* storage blocked: fall back to memory */ }
    return memoryStore || emptyStore();
  }

  function writeStore(store) {
    memoryStore = store;
    try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch (e) { /* memory only */ }
  }

  function newId() {
    return (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));
  }

  async function listProfiles(role) {
    const own = readStore().profiles.filter((p) => p.role === role);
    const samples = role === 'mentor' && typeof SAMPLE_MENTORS !== 'undefined' ? SAMPLE_MENTORS : [];
    return [...own, ...samples];
  }

  async function listLocalPeople() {
    return readStore().profiles.filter((p) => !p.imported);
  }

  /** Adds or updates sign-ups by id; does not change who "me" is. */
  async function importProfiles(profiles) {
    const s = readStore();
    for (const p of profiles) {
      const saved = { ...p, updatedAt: new Date().toISOString() };
      const i = s.profiles.findIndex((x) => x.id === p.id);
      if (i >= 0) s.profiles[i] = saved; else s.profiles.push(saved);
    }
    writeStore(s);
  }

  async function getMe() {
    const s = readStore();
    return s.profiles.find((p) => p.id === s.meId) || null;
  }

  async function setMe(id) {
    const s = readStore();
    s.meId = id;
    writeStore(s);
  }

  async function saveProfile(profile) {
    const s = readStore();
    const saved = { ...profile, id: profile.id || newId(), updatedAt: new Date().toISOString() };
    const i = s.profiles.findIndex((p) => p.id === saved.id);
    if (i >= 0) s.profiles[i] = saved; else s.profiles.push(saved);
    s.meId = saved.id;
    writeStore(s);
    return saved;
  }

  async function listRequests() {
    return readStore().requests;
  }

  async function sendRequest(menteeId, mentorId) {
    const s = readStore();
    if (s.requests.some((r) => r.menteeId === menteeId && (r.status === 'pending' || r.status === 'accepted'))) {
      throw new Error('You already have an open request. Cancel it first.');
    }
    const req = { id: newId(), menteeId, mentorId, status: 'pending', at: new Date().toISOString() };
    s.requests.push(req);
    writeStore(s);
    return req;
  }

  /** The coordinator pairs a mentee with a mentor; the pair is final. */
  async function createMatch(menteeId, mentorId) {
    const s = readStore();
    if (s.requests.some((r) => r.menteeId === menteeId && r.status === 'accepted')) {
      throw new Error('That mentee is already matched. Undo the match first.');
    }
    const req = { id: newId(), menteeId, mentorId, status: 'accepted', by: 'coordinator', at: new Date().toISOString() };
    s.requests.push(req);
    writeStore(s);
    return req;
  }

  async function setRequestStatus(id, status) {
    const s = readStore();
    const req = s.requests.find((r) => r.id === id);
    if (!req) throw new Error('That request no longer exists.');
    req.status = status;
    writeStore(s);
    return req;
  }

  return {
    get,
    post,
    getAuthHeaders,
    refreshIfNeeded,
    listProfiles,
    listLocalPeople,
    importProfiles,
    createMatch,
    getMe,
    setMe,
    saveProfile,
    listRequests,
    sendRequest,
    setRequestStatus,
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
