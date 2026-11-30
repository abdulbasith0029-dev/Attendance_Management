// Attendance calculation engine.
// Percentages are whole-number targets (e.g. 75 for 75%). All threshold math
// uses integers so results are exact (no floating-point rounding surprises).

const DEFAULT_THRESHOLDS = { danger: 60, good: 75 }; // admin-configurable

// Attendance % from actual counts. Holidays and unmarked classes must be
// excluded by the caller: `conducted` = present + absent only.
function percentage(attended, conducted) {
  if (!conducted) return null; // no working classes yet
  return (attended / conducted) * 100;
}

// Zone classification: DANGER < 60, NORMAL 60 to <75, GOOD >= 75.
function zone(pct, thresholds = DEFAULT_THRESHOLDS) {
  if (pct === null || pct === undefined) return 'NO_DATA';
  if (pct < thresholds.danger) return 'DANGER';
  if (pct < thresholds.good) return 'NORMAL';
  return 'GOOD';
}

// Max number of future classes that can be missed while staying >= target.
// Solves: attended / (conducted + x) >= target  =>  x <= (100*attended - target*conducted) / target
function maxMissable(attended, conducted, targetPct) {
  if (targetPct <= 0 || targetPct > 100) throw new RangeError('targetPct must be in (0, 100]');
  const numer = 100 * attended - targetPct * conducted;
  if (numer < 0) return 0; // already below target: cannot afford any misses
  return Math.floor(numer / targetPct);
}

// Consecutive future classes that must be attended (no absences) to reach target.
// Solves: (attended + y) / (conducted + y) >= target  =>  y >= (target*conducted - 100*attended) / (100 - target)
function classesNeeded(attended, conducted, targetPct) {
  if (targetPct <= 0 || targetPct > 100) throw new RangeError('targetPct must be in (0, 100]');
  if (targetPct === 100) return conducted === attended ? 0 : null; // 100% only reachable if already perfect
  const numer = targetPct * conducted - 100 * attended;
  if (numer <= 0) return 0; // already at or above target
  const denom = 100 - targetPct;
  return Math.floor((numer + denom - 1) / denom); // integer ceiling
}

// Live simulator: predicted % after planned future attended / missed classes.
// Does not touch official records.
function predict(attended, conducted, plannedAttend, plannedMiss) {
  const a = attended + plannedAttend;
  const c = conducted + plannedAttend + plannedMiss;
  return percentage(a, c);
}

// Summary for one target: status + required classes + allowed misses.
function targetSummary(attended, conducted, targetPct) {
  const pct = percentage(attended, conducted);
  const meets = pct !== null && pct >= targetPct;
  return {
    target: targetPct,
    currentPct: pct,
    meets,
    classesNeeded: meets ? 0 : classesNeeded(attended, conducted, targetPct),
    maxMissable: meets ? maxMissable(attended, conducted, targetPct) : 0,
  };
}

const AttendanceCalc = {
  DEFAULT_THRESHOLDS,
  percentage,
  zone,
  maxMissable,
  classesNeeded,
  predict,
  targetSummary,
};

// Browser support: makes the calculator available to the web pages.
// (Node tests still use the original calc.js in attendance-core.)
if (typeof window !== 'undefined') window.AttendanceCalc = AttendanceCalc;
