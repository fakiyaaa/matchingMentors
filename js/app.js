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
  const views = { start: $('view-start'), form: $('view-form'), matches: $('view-matches'), coordinate: $('view-coordinate') };
  let me = null;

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
    if (name === 'matches' && !me) name = 'start';
    if (name === 'form' && !role) name = 'start';

    if (name === 'start') await renderStart();
    if (name === 'form') renderForm(role, me && me.role === role ? me : null);
    if (name === 'matches') await renderMatches();
    if (name === 'coordinate') await renderCoordinator();

    const swap = () => {
      Object.entries(views).forEach(([n, v]) => { v.hidden = n !== name; });
      $('top-actions').hidden = name === 'start' || (!me && name !== 'coordinate');
      $('edit-btn').hidden = !me || name === 'coordinate';
      $('main-content').scrollTop = 0;
    };
    if (document.startViewTransition && !fromHistory) document.startViewTransition(swap); else swap();

    const url = name === 'start' ? '?' : name === 'form' ? `?view=form&role=${role}` : `?view=${name}`;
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

  document.querySelectorAll('.role-choice').forEach((btn) => {
    btn.addEventListener('click', () => {
      me = null;
      showView('form', { role: btn.dataset.role });
    });
  });

  async function renderStart() {
    const people = await API.listLocalPeople();
    const list = $('local-people-list');
    list.replaceChildren(...people.map((p) => el('li', {},
      el('button', {
        type: 'button', class: 'person-row',
        onclick: async () => { await API.setMe(p.id); me = p; showView('matches'); },
      },
        el('span', { class: 'body-strong', text: p.name }),
        el('span', { class: 'caption', text: p.role === 'mentor' ? 'Mentor' : 'Mentee' }),
      ),
    )));
    $('local-people').hidden = people.length === 0;
  }

  $('coordinate-choice').addEventListener('click', () => showView('coordinate'));
  $('switch-btn').addEventListener('click', () => showView('start'));
  $('edit-btn').addEventListener('click', () => { if (me) showView('form', { role: me.role }); });

  /* ================================================================
     QUESTIONNAIRE
  ================================================================ */

  const form = $('profile-form');
  let formRole = null;
  let formProfile = null;

  function choiceQuestion(q, role, value) {
    const multi = q.type === 'multi';
    const values = multi ? (value || []) : (value ? [value] : []);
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
        : textQuestion(q, role, profile && profile[q.id]));
    form.replaceChildren(...fields,
      el('button', { type: 'submit', class: 'btn btn-primary btn-full', text: role === 'mentor' ? 'Save and see requests' : 'Save and see mentors' }));
  }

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
      .filter((q) => q.required && (!q.roles || q.roles.includes(formRole)))
      .filter((q) => (Array.isArray(answers[q.id]) ? answers[q.id].length === 0 : !answers[q.id]))
      .map((q) => labelFor(q, formRole));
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

  async function act(fn) {
    try { await fn(); await renderMatches(); } catch (err) { showError($('matches-error'), err.message); }
  }

  async function renderMatches() {
    showError($('matches-error'), '');
    try {
      if (me.role === 'mentor') await renderMentor(); else await renderMentee();
    } catch (err) {
      showError($('matches-error'), err.message);
    }
  }

  async function renderMentee() {
    $('matches-heading').textContent = 'Mentors for you';
    const [mentors, requests] = await Promise.all([API.listProfiles('mentor'), API.listRequests()]);
    const byId = Object.fromEntries(mentors.map((m) => [m.id, m]));
    const mine = requests.filter((r) => r.menteeId === me.id);
    const accepted = mine.find((r) => r.status === 'accepted');
    const pending = mine.find((r) => r.status === 'pending');
    const declined = new Set(mine.filter((r) => r.status === 'declined').map((r) => r.mentorId));
    const body = $('matches-body');

    if (accepted && byId[accepted.mentorId]) {
      const m = byId[accepted.mentorId];
      $('matches-heading').textContent = 'Your mentor';
      body.replaceChildren(el('article', { class: 'card match-card is-matched' },
        personHeader(m),
        el('p', {}, el('span', { class: 'caption', text: 'Contact ' }), el('span', { class: 'body-strong', text: m.contact || '' })),
        commonList(Match.compare(me, m)),
        note(m.note, m.name),
      ));
      return;
    }

    const ranked = Match.rankMentors(me, mentors.filter((m) => !declined.has(m.id)), takenCounts(requests));
    if (!ranked.length) {
      body.replaceChildren(el('div', { class: 'card empty' },
        el('p', { class: 'body-strong', text: 'No mentors with open spots yet.' })));
      return;
    }

    body.replaceChildren(...ranked.map((r) => {
      const m = r.mentor;
      const isPending = pending && pending.mentorId === m.id;
      let action;
      if (isPending) {
        action = el('div', { class: 'card-actions' },
          el('span', { class: 'caption', text: m.sample ? 'Requested. Sample mentors cannot reply.' : `Requested. Waiting for ${m.name}.` }),
          el('button', { type: 'button', class: 'btn btn-ghost', text: 'Cancel request', onclick: () => act(() => API.setRequestStatus(pending.id, 'cancelled')) }));
      } else {
        action = el('div', { class: 'card-actions' },
          el('button', {
            type: 'button', class: 'btn btn-primary', text: 'Ask to be my mentor', disabled: !!pending,
            onclick: () => act(() => API.sendRequest(me.id, m.id)),
          }));
      }
      return el('article', { class: 'card match-card' + (isPending ? ' is-pending' : '') },
        personHeader(m),
        commonList(r),
        r.notOffered.length ? el('p', { class: 'caption', text: `Not listed: ${r.notOffered.join(', ')}` }) : null,
        note(m.note, m.name),
        action,
      );
    }));
  }

  async function renderMentor() {
    $('matches-heading').textContent = 'Your mentees';
    const [mentees, requests] = await Promise.all([API.listProfiles('mentee'), API.listRequests()]);
    const byId = Object.fromEntries(mentees.map((m) => [m.id, m]));
    const toMe = requests.filter((r) => r.mentorId === me.id && byId[r.menteeId]);
    const accepted = toMe.filter((r) => r.status === 'accepted');
    const pending = toMe.filter((r) => r.status === 'pending');
    const cap = Match.capacityOf(me);
    const full = accepted.length >= cap;
    const body = $('matches-body');

    const sections = [el('p', { class: 'tabular', text: `${accepted.length} of ${cap} spots taken` })];

    if (accepted.length) {
      sections.push(el('h3', { class: 'section-header', text: 'Matched' }), ...accepted.map((r) => {
        const t = byId[r.menteeId];
        return el('article', { class: 'card match-card is-matched' },
          personHeader(t),
          el('p', {}, el('span', { class: 'caption', text: 'Contact ' }), el('span', { class: 'body-strong', text: t.contact || '' })),
          commonList(Match.compare(t, me)),
          note(t.note, t.name));
      }));
    }

    sections.push(el('h3', { class: 'section-header', text: 'Requests' }));
    if (!pending.length) {
      sections.push(el('div', { class: 'card empty' }, el('p', { class: 'body-strong', text: 'No requests yet.' })));
    } else {
      sections.push(...pending.map((r) => {
        const t = byId[r.menteeId];
        const result = Match.compare(t, me);
        return el('article', { class: 'card match-card' },
          personHeader(t),
          commonList(result),
          result.notOffered.length ? el('p', { class: 'caption', text: `Also hoping for: ${result.notOffered.join(', ')}` }) : null,
          note(t.note, t.name),
          el('div', { class: 'card-actions' },
            full ? el('span', { class: 'caption', text: 'Your spots are full.' }) : null,
            el('button', { type: 'button', class: 'btn btn-ghost', text: 'Decline', onclick: () => act(() => API.setRequestStatus(r.id, 'declined')) }),
            el('button', { type: 'button', class: 'btn btn-primary', text: 'Accept', disabled: full, onclick: () => act(() => API.setRequestStatus(r.id, 'accepted')) })));
      }));
    }
    body.replaceChildren(...sections);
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
    const [mentees, mentors, requests] = await Promise.all([API.listProfiles('mentee'), API.listProfiles('mentor'), API.listRequests()]);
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
        el('p', {}, el('span', { class: 'body-strong', text: t.name }), el('span', { class: 'caption', text: ` ${t.contact || ''}` })),
        el('p', {}, el('span', { class: 'body-strong', text: m.name }), el('span', { class: 'caption', text: ` ${m.contact || ''}` })),
        commonList(Match.compare(t, m)),
        el('div', { class: 'card-actions' },
          el('button', { type: 'button', class: 'btn btn-ghost', text: 'Undo match', onclick: () => coordAct(() => API.setRequestStatus(r.id, 'cancelled')) })));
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
    me = await API.getMe();
    const params = new URLSearchParams(window.location.search);
    const view = params.get('view') || (me ? 'matches' : 'start');
    const role = params.get('role');
    history.replaceState({ view, role }, '', window.location.search || '?');
    showView(view, { role, fromHistory: true });
  }

  init();
})();
