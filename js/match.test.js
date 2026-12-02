// Run: node js/match.test.js
const assert = require('node:assert/strict');
const { Match } = require('./match.js');
const { QUESTIONS } = require('./questions.js');

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

const mentee = {
  id: 'e1', name: 'Ana', city: 'Seoul',
  support: ['Settling into the city', 'Coursework'],
  majors: ['Business'], languages: ['English', 'Spanish'],
  interests: ['Music'], frequency: 'Weekly', format: ['Video call'],
};

test('compare lists exactly what is shared, case-insensitively', () => {
  const r = Match.compare(mentee, {
    city: 'seoul', support: ['Coursework'], majors: ['Business'],
    languages: ['Spanish'], interests: [], frequency: 'Monthly', format: ['Video call'],
  });
  assert.equal(r.shared.city, 'Seoul');
  assert.deepEqual(r.shared.support, ['Coursework']);
  assert.deepEqual(r.shared.languages, ['Spanish']);
  assert.equal(r.shared.frequency, null);
  assert.deepEqual(r.notOffered, ['Settling into the city']);
  assert.equal(r.score, 4 + 3 + 2 + 2 + 1);
});

test('missing answers score zero instead of throwing', () => {
  const r = Match.compare({ name: 'x' }, { name: 'y' });
  assert.equal(r.score, 0);
  assert.deepEqual(r.notOffered, []);
});

test('rankMentors orders by score, then by name', () => {
  const mentors = [
    { id: 'b', name: 'Bea', city: 'Berlin' },
    { id: 'a', name: 'Al', city: 'Berlin' },
    { id: 'c', name: 'Cy', city: 'Seoul', support: ['Coursework'] },
  ];
  assert.deepEqual(Match.rankMentors(mentee, mentors).map((r) => r.mentor.id), ['c', 'a', 'b']);
});

test('rankMentors leaves out mentors whose spots are full', () => {
  const mentors = [
    { id: 'm1', name: 'One', capacity: '1' },
    { id: 'm2', name: 'Two', capacity: '2' },
  ];
  const ranked = Match.rankMentors(mentee, mentors, { m1: 1, m2: 1 });
  assert.deepEqual(ranked.map((r) => r.mentor.id), ['m2']);
});

test('suggestPairs gives each mentee their best mentor with a spot left', () => {
  const mentors = [
    { id: 'seoul', name: 'Seoul mentor', city: 'Seoul', capacity: '1' },
    { id: 'other', name: 'Other mentor', city: 'Berlin', capacity: '2' },
  ];
  const second = { ...mentee, id: 'e2' };
  assert.deepEqual(Match.suggestPairs([mentee, second], mentors), { e1: 'seoul', e2: 'other' });
});

test('suggestPairs counts existing matches and leaves out mentees with no open mentor', () => {
  const mentors = [{ id: 'm1', name: 'One', capacity: '1' }];
  assert.deepEqual(Match.suggestPairs([mentee], mentors, { m1: 1 }), {});
});

test('every weighted field is a question both roles answer', () => {
  for (const key of Object.keys(Match.WEIGHTS)) {
    const q = QUESTIONS.find((x) => x.id === key);
    assert.ok(q, `no question for ${key}`);
    assert.ok(!q.roles, `${key} must be asked of both roles`);
  }
});

let failed = 0;
for (const t of tests) {
  try { t.fn(); console.log(`ok   ${t.name}`); }
  catch (e) { failed++; console.log(`FAIL ${t.name}\n     ${e.message}`); }
}
console.log(`\n${tests.length - failed}/${tests.length} passed`);
process.exit(failed ? 1 : 0);
