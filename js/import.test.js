// Run: node js/import.test.js
const assert = require('node:assert/strict');
const { Import } = require('./import.js');
const { QUESTIONS } = require('./questions.js');

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

test('parseCsv handles quotes, escaped quotes, commas and CRLF', () => {
  const rows = Import.parseCsv('a,b\r\n"x, y","say ""hi"""\r\n\r\n');
  assert.deepEqual(rows, [['a', 'b'], ['x, y', 'say "hi"']]);
});

test('toProfiles reads Google Form headers by question label or id', () => {
  const csv = [
    'Timestamp,Are you a mentee or a mentor?,Your name,contact,Which city are you in this semester?,What can you help with?,How many mentees can you take?',
    '1/1/2027,Mentor,Ana,ana@example.com,Seoul,"Coursework, Making friends",2',
    '1/1/2027,Mentee,Bo,bo@example.com,Berlin,Coursework,',
  ].join('\n');
  const { profiles, skipped } = Import.toProfiles(csv, QUESTIONS);
  assert.equal(skipped, 0);
  assert.equal(profiles[0].role, 'mentor');
  assert.equal(profiles[0].city, 'Seoul');
  assert.deepEqual(profiles[0].support, ['Coursework', 'Making friends']);
  assert.equal(profiles[0].capacity, '2');
  assert.equal(profiles[1].role, 'mentee');
  assert.equal(profiles[1].name, 'Bo');
});

test('the same person imported twice keeps the same id', () => {
  const csv = 'Role,name,contact\nMentee,Bo,BO@example.com\n';
  assert.equal(Import.toProfiles(csv, QUESTIONS).profiles[0].id, Import.toProfiles(csv, QUESTIONS).profiles[0].id);
});

test('rows with no role or no name are skipped and counted', () => {
  const csv = 'Role,name\nVolunteer,Cy\nMentor,\nMentor,Di\n';
  const { profiles, skipped } = Import.toProfiles(csv, QUESTIONS);
  assert.deepEqual(profiles.map((p) => p.name), ['Di']);
  assert.equal(skipped, 2);
});

let failed = 0;
for (const t of tests) {
  try { t.fn(); console.log(`ok   ${t.name}`); }
  catch (e) { failed++; console.log(`FAIL ${t.name}\n     ${e.message}`); }
}
console.log(`\n${tests.length - failed}/${tests.length} passed`);
process.exit(failed ? 1 : 0);
