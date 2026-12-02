/**
 * Matching. Pure functions, no DOM, no storage.
 *
 * A pair's score is a weighted count of shared answers. The score only
 * orders the list; what people see is the shared answers themselves.
 */
const Match = (() => {
  'use strict';

  const WEIGHTS = { city: 4, support: 3, majors: 2, languages: 2, interests: 1, frequency: 1, format: 1 };

  const norm = (s) => String(s).trim().toLowerCase();

  function overlap(a, b) {
    const other = new Set((b || []).map(norm));
    return (a || []).filter((x) => other.has(norm(x)));
  }

  function sameValue(a, b) {
    return a && b && norm(a) === norm(b) ? a : null;
  }

  function compare(mentee, mentor) {
    const shared = {
      city: sameValue(mentee.city, mentor.city),
      support: overlap(mentee.support, mentor.support),
      majors: overlap(mentee.majors, mentor.majors),
      languages: overlap(mentee.languages, mentor.languages),
      interests: overlap(mentee.interests, mentor.interests),
      frequency: sameValue(mentee.frequency, mentor.frequency),
      format: overlap(mentee.format, mentor.format),
    };
    const offered = new Set(shared.support.map(norm));
    const notOffered = (mentee.support || []).filter((x) => !offered.has(norm(x)));

    let score = 0;
    for (const [key, w] of Object.entries(WEIGHTS)) {
      const v = shared[key];
      score += Array.isArray(v) ? v.length * w : (v ? w : 0);
    }
    return { score, shared, notOffered };
  }

  function capacityOf(mentor) {
    const n = parseInt(mentor.capacity, 10);
    return n > 0 ? n : 1;
  }

  /** Mentors for one mentee, best first. Full mentors are left out. */
  function rankMentors(mentee, mentors, takenByMentorId = {}) {
    return mentors
      .filter((m) => (takenByMentorId[m.id] || 0) < capacityOf(m))
      .map((m) => ({ mentor: m, ...compare(mentee, m) }))
      .sort((a, b) => b.score - a.score || norm(a.mentor.name).localeCompare(norm(b.mentor.name)));
  }

  /**
   * A first draft of pairs for the coordinator to review: each mentee,
   * in the order given, gets their best mentor who still has a spot.
   * Returns { menteeId: mentorId }; a mentee with no open mentor is left out.
   */
  function suggestPairs(mentees, mentors, takenByMentorId = {}) {
    const taken = { ...takenByMentorId };
    const pairs = {};
    for (const mentee of mentees) {
      const best = rankMentors(mentee, mentors, taken)[0];
      if (!best) continue;
      pairs[mentee.id] = best.mentor.id;
      taken[best.mentor.id] = (taken[best.mentor.id] || 0) + 1;
    }
    return pairs;
  }

  return { WEIGHTS, compare, rankMentors, capacityOf, suggestPairs };
})();

if (typeof module !== 'undefined') module.exports = { Match };
