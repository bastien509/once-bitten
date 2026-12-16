// How the score is built, in words. Shown on the release page and returned to the Rovo agent,
// so anyone can see why a release got the score it got. Keep in step with readiness.js.

export const SCORING_RULES = Object.freeze([
  { check: 'Top-priority work', rule: '20 points for each open Highest, Critical or Blocker item, up to 40. Any one of them forces a Hold.' },
  { check: 'Blocked work', rule: '8 points for each open item blocked by unfinished work, up to 16.' },
  { check: 'Progress vs. date', rule: 'Up to 20 points when more than 20% of the work is open with 3 days or less to go; 15 when the date has passed; 10 when the release is empty.' },
  { check: 'Late scope', rule: '5 points for each item added in the 3 days before the release date, up to 15.' },
  { check: 'Reopened work', rule: '5 points for each item that went from done back to open, up to 15.' },
  { check: 'Ownership', rule: '8 points when one person holds more than half of 4 or more open items; 3 for each open item with no owner, up to 9.' },
  { check: 'Pull requests and builds', rule: '6 points for each done item whose pull request is still open (up to 18) and 5 for each item with a failing build (up to 15), 25 at most.' },
  { check: 'Release memory', rule: '6 points for each component that broke after past releases more than usual for the project (at least one bug per release and 1.5 times the project average); 10 when it had 4 or more bugs; up to 18.' },
]);

export const VERDICT_BANDS = 'Go at 80 or more, Caution from 60 to 79, Hold below 60. An open top-priority item is always a Hold. Points are fixed, not learned, so the same facts always give the same score.';
