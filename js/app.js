/**
 * App: choose a role, answer the questions, see matches.
 *
 * Views are <section> elements toggled by showView(). Every view has a
 * URL (?view=form&role=mentee, ?view=matches). All data goes through
 * API (js/api.js); matching is Match (js/match.js).
 */

(function() {
  try {
    const saved = localStorage.getItem('app_theme');
    if (saved === 'dark') document.documentElement.setAttribute('data-theme', 'dark');
  } catch (e) { /* storage blocked */ }
})();

(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);

  function el(tag, props = {}, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat()) if (c != null && c !== false) n.append(c);
    return n;
  }

  const APP_NAME = 'Mentor Match';
  const views = { auth: $('view-auth'), start: $('view-start'), form: $('view-form'), matches: $('view-matches'), coordinate: $('view-coordinate') };
  let me = null;
  let user = null;
  let coordinatorIn = false;

  function labelFor(q, role) {
    return typeof q.label === 'string' ? q.label : q.label[role];
  }

  function showError(box, msg) {
    box.textContent = msg;
    box.hidden = !msg;
  }

  /* ================================================================
     VIEW SYSTEM
  ================================================================ */

  async function showView(name, opts = {}) {
    const { role, fromHistory = false } = opts;
    if (!user) name = 'auth';
    if (user && name === 'auth') name = 'start';
    if (name === 'matches' && !me) name = 'start';
    if (name === 'form' && !role) name = 'start';

    if (name === 'start') $('coordinate-choice').hidden = !coordinatorIn;
    if (name === 'form') renderForm(role, me && me.role === role ? me : null);
    if (name === 'matches') await renderMatches();
    if (name === 'coordinate') await renderCoordinator();

    const swap = () => {
      Object.entries(views).forEach(([n, v]) => { v.hidden = n !== name; });
      $('top-actions').hidden = name === 'auth';
      $('edit-btn').hidden = name !== 'matches';
      $('main-content').scrollTop = 0;
    };
    if (document.startViewTransition && !fromHistory) document.startViewTransition(swap); else swap();

    const url = name === 'start' || name === 'auth' ? '?' : name === 'form' ? `?view=form&role=${role}` : `?view=${name}`;
    if (!fromHistory) history.pushState({ view: name, role }, '', url);
    document.title = name === 'matches' ? `${APP_NAME}: matches` : APP_NAME;
  }

  window.addEventListener('popstate', (e) => {
    const s = e.state || {};
    showView(s.view || 'start', { role: s.role, fromHistory: true });
  });

  /* ================================================================
     START
  ================================================================ */

  document.querySelectorAll('.role-choice[data-role]').forEach((btn) => {
    btn.addEventListener('click', () => {
      me = null;
      showView('form', { role: btn.dataset.role });
    });
  });

  $('coordinate-choice').addEventListener('click', () => showView('coordinate'));
  $('switch-btn').addEventListener('click', async () => {
    await API.signOut();
    user = null; me = null; coordinatorIn = false;
    signingUp = false;
    renderAuthMode();
    showView('auth');
  });

  /* ================================================================
     SIGN IN / SIGN UP
  ================================================================ */

  let signingUp = false;

  function renderAuthMode() {
    $('auth-heading').textContent = signingUp ? 'Create an account' : 'Sign in';
    $('auth-submit').textContent = signingUp ? 'Create account' : 'Sign in';
    $('auth-toggle').textContent = signingUp ? 'I already have an account' : 'Create an account';
    $('auth-password').autocomplete = signingUp ? 'new-password' : 'current-password';
    showError($('auth-error'), '');
  }

  $('auth-toggle').addEventListener('click', () => { signingUp = !signingUp; renderAuthMode(); });

  $('auth-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = $('auth-email').value.trim();
    const password = $('auth-password').value;
    if (!email || !password) { showError($('auth-error'), 'Enter your email and a password.'); return; }
    try {
      if (signingUp && !(await API.signUp(email, password))) {
        showError($('auth-error'), 'Check your email to confirm your account, then sign in.');
        return;
      }
      if (!signingUp) await API.signIn(email, password);
      $('auth-password').value = '';
      await loadSession();
      showView(me ? 'matches' : coordinatorIn ? 'coordinate' : 'start');
    } catch (err) {
      showError($('auth-error'), err.message);
    }
  });

  async function loadSession() {
    user = await API.currentUser();
    me = user ? await API.getMe() : null;
    coordinatorIn = user ? await API.isCoordinator() : false;
  }
  $('edit-btn').addEventListener('click', () => { if (me) showView('form', { role: me.role }); });

  /* ================================================================
     QUESTIONNAIRE
  ================================================================ */

  const form = $('profile-form');
  let formRole = null;
  let formProfile = null;

  function choiceQuestion(q, role, value) {
    const multi = q.type === 'multi';
    const values = [].concat(value || []);
    const known = new Set(q.options);
    const otherValues = values.filter((v) => !known.has(v));

    const chips = q.options.map((opt) => el('label', { class: 'chip' },
      el('input', { type: multi ? 'checkbox' : 'radio', name: q.id, value: opt, checked: values.includes(opt) }),
      el('span', { text: opt }),
    ));

    let otherInput = null;
    if (q.other) {
      otherInput = el('input', {
        type: 'text', class: 'field-input other-input', name: `${q.id}__other`,
        'aria-label': `${labelFor(q, role)}: other`,
        placeholder: multi ? 'Separate with commas' : '',
        value: otherValues.join(', '),
      });
      otherInput.hidden = otherValues.length === 0;
      const otherBox = el('input', {
        type: multi ? 'checkbox' : 'radio', name: q.id, value: '__other', checked: otherValues.length > 0,
      });
      chips.push(el('label', { class: 'chip' }, otherBox, el('span', { text: 'Other' })));
    }

    const fs = el('fieldset', { class: 'question' },
      el('legend', { class: 'body-strong', text: labelFor(q, role) + (q.required ? '' : ' (optional)') }),
      el('div', { class: 'chips' }, chips),
      otherInput,
    );
    if (otherInput) {
      fs.addEventListener('change', () => {
        const on = fs.querySelector('input[value="__other"]').checked;
        otherInput.hidden = !on;
        if (on && document.activeElement?.value === '__other') otherInput.focus();
      });
    }
    return fs;
  }

  function textQuestion(q, role, value) {
    const id = `q-${q.id}`;
    const input = q.type === 'textarea'
      ? el('textarea', { id, name: q.id, class: 'field-input', rows: '3' })
      : el('input', { id, name: q.id, type: 'text', class: 'field-input', autocomplete: q.id === 'name' ? 'name' : 'off' });
    input.value = value || '';
    return el('div', { class: 'field-group' },
      el('label', { for: id, class: 'body-strong field-label', text: labelFor(q, role) + (q.required ? '' : ' (optional)') }),
      q.hint ? el('p', { class: 'caption', text: q.hint }) : null,
      input,
    );
  }

  function renderForm(role, profile) {
    formRole = role;
    formProfile = profile;
    $('form-heading').textContent = role === 'mentor' ? 'About you as a mentor' : 'About you as a mentee';
    showError($('form-error'), '');
    const fields = QUESTIONS
      .filter((q) => !q.roles || q.roles.includes(role))
      .map((q) => (q.type === 'single' || q.type === 'multi')
        ? choiceQuestion(q, role, profile && profile[q.id])
        : q.type === 'contacts'
          ? contactQuestions(q, profile)
          : textQuestion(q, role, profile && profile[q.id]));
    form.replaceChildren(...fields,
      el('button', { type: 'submit', class: 'btn btn-primary btn-full', text: 'Save' }));
    syncContactField();
  }

  function savedContacts(p) {
    if (!p) return {};
    if (p.contact && typeof p.contact === 'object') return p.contact;
    const method = [].concat(p.contactMethod || [])[0];
    return method && p.contact ? { [method]: p.contact } : {};
  }

  function contactQuestions(q, profile) {
    const saved = savedContacts(profile);
    return el('div', { id: 'contact-fields' },
      q.hint ? el('p', { class: 'caption', text: q.hint }) : null,
      ...Object.entries(q.labelByMethod).map(([method, label]) => {
        const id = `q-contact-${method}`;
        const input = el('input', {
          id, name: `contact__${method}`, class: 'field-input', autocomplete: 'off',
          type: method === 'Email' ? 'email' : 'text',
          placeholder: method === 'Email' ? 'name@example.com' : '@username',
        });
        input.value = saved[method] || '';
        return el('div', { class: 'field-group', 'data-method': method },
          el('label', { for: id, class: 'body-strong field-label', text: label }),
          input,
        );
      }));
  }

  function syncContactField() {
    const chosen = new Set([...form.querySelectorAll('input[name="contactMethod"]:checked')].map((x) => x.value));
    form.querySelectorAll('.field-group[data-method]').forEach((g) => { g.hidden = !chosen.has(g.dataset.method); });
    const box = $('contact-fields');
    if (box) box.hidden = chosen.size === 0;
    const emailInput = $('q-contact-Email');
    if (emailInput && chosen.has('Email') && !emailInput.value) emailInput.value = user?.email || '';
  }

  form.addEventListener('change', (e) => { if (e.target.name === 'contactMethod') syncContactField(); });

  function readForm() {
    const data = new FormData(form);
    const out = {};
    for (const q of QUESTIONS.filter((q) => !q.roles || q.roles.includes(formRole))) {
      if (q.type === 'multi' || q.type === 'single') {
        let vals = data.getAll(q.id).filter((v) => v !== '__other');
        if (data.getAll(q.id).includes('__other')) {
          const typed = String(data.get(`${q.id}__other`) || '');
          const parts = q.type === 'multi' ? typed.split(',') : [typed];
          vals = vals.concat(parts.map((s) => s.trim()).filter(Boolean));
        }
        out[q.id] = q.type === 'multi' ? vals : (vals[0] || '');
      } else if (q.type === 'contacts') {
        const chosen = data.getAll('contactMethod');
        out[q.id] = Object.fromEntries(chosen
          .map((m) => [m, String(data.get(`contact__${m}`) || '').trim()])
          .filter(([, v]) => v));
      } else {
        out[q.id] = String(data.get(q.id) || '').trim();
      }
    }
    return out;
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const answers = readForm();
    const missing = QUESTIONS
      .filter((q) => q.required && (!q.roles || q.roles.includes(formRole)) && q.type !== 'contacts')
      .filter((q) => (Array.isArray(answers[q.id]) ? answers[q.id].length === 0 : !answers[q.id]))
      .map((q) => labelFor(q, formRole));
    const contactQ = QUESTIONS.find((q) => q.type === 'contacts');
    for (const m of answers.contactMethod || []) {
      if (!answers.contact?.[m]) missing.push(contactQ.labelByMethod[m]);
    }
    if (missing.length) {
      showError($('form-error'), `Still needed: ${missing.join('; ')}`);
      $('main-content').scrollTop = 0;
      return;
    }
    try {
      me = await API.saveProfile({ ...answers, role: formRole, id: formProfile?.id });
      showView('matches');
    } catch (err) {
      showError($('form-error'), err.message);
    }
  });

  /* ================================================================
     MATCHES
  ================================================================ */

  const COMMON_LABELS = [
    ['city', 'Same city'],
    ['support', 'Help with'],
    ['majors', 'Majors'],
    ['languages', 'Languages'],
    ['interests', 'Interests'],
    ['frequency', 'Meeting'],
    ['format', 'Meet by'],
  ];

  function commonList(result) {
    const rows = COMMON_LABELS
      .map(([key, label]) => {
        const v = result.shared[key];
        const items = Array.isArray(v) ? v : (v ? [v] : []);
        return items.length ? [el('dt', { class: 'caption', text: label }), el('dd', { class: 'chips' }, items.map((t) => el('span', { class: 'tag', text: t })))] : null;
      })
      .filter(Boolean);
    if (!rows.length) return el('p', { class: 'caption', text: 'Nothing in common from the answers.' });
    return el('dl', { class: 'common' }, rows.flat());
  }

  function note(text, who) {
    return text ? el('blockquote', { class: 'note', 'aria-label': `In ${who}'s words` }, text) : null;
  }

  function personHeader(p, extra) {
    return el('div', { class: 'card-head' },
      el('span', { class: 'body-strong', text: p.name }),
      p.sample ? el('span', { class: 'badge', text: 'Sample' }) : null,
      el('span', { class: 'caption', text: [p.city, extra].filter(Boolean).join(' · ') }),
    );
  }

  function takenCounts(requests) {
    const taken = {};
    requests.filter((r) => r.status === 'accepted').forEach((r) => { taken[r.mentorId] = (taken[r.mentorId] || 0) + 1; });
    return taken;
  }

  async function renderMatches() {
    showError($('matches-error'), '');
    try {
      if (me.role === 'mentor') await renderMentor(); else await renderMentee();
    } catch (err) {
      showError($('matches-error'), err.message);
    }
  }

  function contactText(p) {
    if (p.contact && typeof p.contact === 'object') {
      return Object.entries(p.contact).map(([m, v]) => `${m}: ${v}`).join(' · ');
    }
    return [[].concat(p.contactMethod || []).join(', '), p.contact].filter(Boolean).join(': ');
  }

  const CONTACT_URLS = { Telegram: 'https://t.me/', Instagram: 'https://instagram.com/' };

  function contactLinks(p) {
    const links = Object.entries(savedContacts(p)).filter(([, v]) => v.trim()).map(([method, raw]) => {
      const handle = raw.trim();
      if (method === 'Email') return el('a', { class: 'btn', href: `mailto:${handle}`, text: `Email: ${handle}` });
      const id = handle.replace(/^https?:\/\/(www\.)?(t\.me|instagram\.com)\//i, '').replace(/^@/, '').replace(/\/$/, '');
      return CONTACT_URLS[method]
        ? el('a', { class: 'btn', href: CONTACT_URLS[method] + encodeURIComponent(id), target: '_blank', rel: 'noopener', text: `${method}: @${id}` })
        : el('span', { class: 'body-strong', text: `${method}: ${handle}` });
    });
    return links.length ? el('div', { class: 'contact-links' }, links) : null;
  }

  function waitingCard(text) {
    return el('div', { class: 'card empty' }, el('p', { class: 'body-strong', text }));
  }

  async function renderMentee() {
    $('matches-heading').textContent = 'Your mentor';
    const [mentors, requests] = await Promise.all([API.listProfiles('mentor'), API.listMatches()]);
    const byId = Object.fromEntries(mentors.map((m) => [m.id, m]));
    const accepted = requests.find((r) => r.menteeId === me.id && r.status === 'accepted' && byId[r.mentorId]);
    const body = $('matches-body');
    if (!accepted) {
      body.replaceChildren(waitingCard('Your coordinator will pair you with a mentor.'));
      return;
    }
    const m = byId[accepted.mentorId];
    body.replaceChildren(el('article', { class: 'card match-card is-matched' },
      personHeader(m),
      contactLinks(m),
      commonList(Match.compare(me, m)),
      note(m.note, m.name),
    ));
  }

  async function renderMentor() {
    $('matches-heading').textContent = 'Your mentees';
    const [mentees, requests] = await Promise.all([API.listProfiles('mentee'), API.listMatches()]);
    const byId = Object.fromEntries(mentees.map((m) => [m.id, m]));
    const accepted = requests.filter((r) => r.mentorId === me.id && r.status === 'accepted' && byId[r.menteeId]);
    const sections = [el('p', { class: 'tabular', text: `${accepted.length} of ${Match.capacityOf(me)} spots taken` })];
    if (!accepted.length) sections.push(waitingCard('Your coordinator will pair you with mentees.'));
    sections.push(...accepted.map((r) => {
      const t = byId[r.menteeId];
      return el('article', { class: 'card match-card is-matched' },
        personHeader(t),
        contactLinks(t),
        commonList(Match.compare(t, me)),
        note(t.note, t.name));
    }));
    $('matches-body').replaceChildren(...sections);
  }

  /* ================================================================
     COORDINATOR
  ================================================================ */

  $('import-file').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const { profiles, skipped } = Import.toProfiles(await file.text(), QUESTIONS);
      await API.importProfiles(profiles);
      const msg = `Imported ${profiles.length} sign-ups.` + (skipped ? ` Skipped ${skipped} ${skipped === 1 ? 'row' : 'rows'} with no role or name.` : '');
      showError($('import-result'), msg);
      await renderCoordinator();
    } catch (err) {
      showError($('coordinate-error'), err.message);
    }
  });

  async function coordAct(fn) {
    try { await fn(); await renderCoordinator(); } catch (err) { showError($('coordinate-error'), err.message); }
  }

  function spotsText(m, taken) {
    return `${taken[m.id] || 0} of ${Match.capacityOf(m)} spots taken`;
  }

  function mentorOption(t, r, taken, suggested) {
    const m = r.mentor;
    return el('div', { class: 'option' },
      el('div', { class: 'card-head' },
        el('span', { class: 'body-strong', text: m.name }),
        suggested ? el('span', { class: 'badge', text: 'Suggested' }) : null,
        m.sample ? el('span', { class: 'badge', text: 'Sample' }) : null,
        el('span', { class: 'caption', text: [m.city, spotsText(m, taken)].filter(Boolean).join(' · ') })),
      commonList(r),
      r.notOffered.length ? el('p', { class: 'caption', text: `Not listed: ${r.notOffered.join(', ')}` }) : null,
      el('div', { class: 'card-actions' },
        el('button', { type: 'button', class: 'btn btn-primary', text: `Match with ${m.name}`, onclick: () => coordAct(() => API.createMatch(t.id, m.id)) })));
  }

  async function renderCoordinator() {
    showError($('coordinate-error'), '');
    $('import-btn').hidden = !coordinatorIn;
    if (!coordinatorIn) {
      $('coordinate-body').replaceChildren(waitingCard('This account is not a coordinator.'));
      return;
    }
    const [mentees, mentors, requests] = await Promise.all([API.listProfiles('mentee'), API.listProfiles('mentor'), API.listMatches()]);
    const byId = Object.fromEntries([...mentees, ...mentors].map((p) => [p.id, p]));
    const matches = requests.filter((r) => r.status === 'accepted' && byId[r.menteeId] && byId[r.mentorId]);
    const matched = new Set(matches.map((r) => r.menteeId));
    const taken = takenCounts(matches);
    const waiting = mentees.filter((t) => !matched.has(t.id));
    const suggested = Match.suggestPairs(waiting, mentors, taken);
    const sections = [el('h3', { class: 'section-header', text: `Waiting (${waiting.length})` })];

    if (!waiting.length) sections.push(el('div', { class: 'card empty' }, el('p', { class: 'body-strong', text: 'No mentees waiting.' })));
    for (const t of waiting) {
      const ranked = Match.rankMentors(t, mentors, taken);
      const i = ranked.findIndex((r) => r.mentor.id === suggested[t.id]);
      if (i > 0) ranked.unshift(...ranked.splice(i, 1));
      const [top, rest] = [ranked.slice(0, 3), ranked.slice(3)];
      sections.push(el('article', { class: 'card match-card' },
        personHeader(t, 'Mentee'),
        (t.support || []).length ? el('p', { class: 'caption', text: `Hoping for: ${t.support.join(', ')}` }) : null,
        note(t.note, t.name),
        ranked.length ? null : el('p', { class: 'caption', text: 'No mentor has a spot left.' }),
        top.map((r) => mentorOption(t, r, taken, r.mentor.id === suggested[t.id])),
        rest.length ? el('details', {}, el('summary', { class: 'caption', text: `Other mentors (${rest.length})` }),
          rest.map((r) => mentorOption(t, r, taken, false))) : null));
    }

    sections.push(el('h3', { class: 'section-header', text: `Matched (${matches.length})` }));
    sections.push(...matches.map((r) => {
      const t = byId[r.menteeId];
      const m = byId[r.mentorId];
      return el('article', { class: 'card match-card is-matched' },
        el('p', {}, el('span', { class: 'body-strong', text: t.name }), el('span', { class: 'caption', text: ` ${contactText(t)}` })),
        el('p', {}, el('span', { class: 'body-strong', text: m.name }), el('span', { class: 'caption', text: ` ${contactText(m)}` })),
        commonList(Match.compare(t, m)),
        el('div', { class: 'card-actions' },
          el('button', { type: 'button', class: 'btn btn-ghost', text: 'Undo match', onclick: () => coordAct(() => API.undoMatch(r.id)) })));
    }));

    sections.push(el('h3', { class: 'section-header', text: `Mentors (${mentors.length})` }),
      el('ul', { class: 'people-list' }, mentors.map((m) => el('li', { class: 'person-row' },
        el('span', { class: 'body-strong', text: m.name }),
        el('span', { class: 'caption', text: spotsText(m, taken) })))));
    $('coordinate-body').replaceChildren(...sections);
  }

  /* ================================================================
     BOOT
  ================================================================ */

  async function init() {
    try { await loadSession(); } catch (err) { user = null; me = null; }
    renderAuthMode();
    const params = new URLSearchParams(window.location.search);
    const view = params.get('view') || (me ? 'matches' : coordinatorIn ? 'coordinate' : 'start');
    const role = params.get('role');
    history.replaceState({ view, role }, '', window.location.search || '?');
    showView(view, { role, fromHistory: true });
  }

  init();
})();
