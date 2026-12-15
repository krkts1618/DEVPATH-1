import prisma from '../config/prisma.js';
import {
  addISTDays,
  getISTDateString,
  getISTMonthKey,
  isISTWeekend,
} from '../utils/istDate.util.js';

export const MONTHLY_FREEZE_LIMIT = 4;

/**
 * Computes streak metrics in 1 SQL query using the 5-Day Learning Week rule:
 * - Mon–Fri require completedTasks >= dailyTarget (unless PlannedRestDay or StreakFreeze)
 * - Sat & Sun never break a streak, and extra weekend completions add to totalQualifyingDays & currentStreak
 */
export async function getStreakSummary(istDate = getISTDateString()) {
  const monthKey = getISTMonthKey(istDate);

  const rows = await prisma.$queryRaw`
    WITH settings_cte AS (
      SELECT COALESCE(
        (SELECT "dailyTarget" FROM "AppSettings" WHERE "id" = 'default' LIMIT 1),
        3
      )::int AS "dailyTarget"
    ),
    completions_cte AS (
      SELECT
        COALESCE(
          json_agg(
            json_build_object('date', c."date", 'count', c."count")
            ORDER BY c."date" ASC
          ) FILTER (WHERE c."date" IS NOT NULL),
          '[]'::json
        ) AS "dailyCompletions"
      FROM (
        SELECT
          TO_CHAR(t."completedAt" + INTERVAL '330 minutes', 'YYYY-MM-DD') AS "date",
          COUNT(*)::int AS "count"
        FROM "RoadmapTask" t
        WHERE t."isCompleted" = true
          AND t."completedAt" IS NOT NULL
          AND TO_CHAR(t."completedAt" + INTERVAL '330 minutes', 'YYYY-MM-DD') <= ${istDate}
        GROUP BY 1
      ) c
    ),
    rest_days_cte AS (
      SELECT
        COALESCE(
          json_agg(prd."restDate" ORDER BY prd."restDate" ASC)
          FILTER (WHERE prd."restDate" IS NOT NULL),
          '[]'::json
        ) AS "restDates"
      FROM "PlannedRestDay" prd
      WHERE prd."restDate" <= ${istDate}
    ),
    freezes_cte AS (
      SELECT
        COALESCE(
          json_agg(
            json_build_object('freezeDate', sf."freezeDate", 'monthKey', sf."monthKey")
            ORDER BY sf."freezeDate" ASC
          ) FILTER (WHERE sf."freezeDate" IS NOT NULL),
          '[]'::json
        ) AS "freezes"
      FROM "StreakFreeze" sf
      WHERE sf."freezeDate" <= ${istDate}
    )
    SELECT
      (SELECT "dailyTarget" FROM settings_cte) AS "dailyTarget",
      (SELECT "dailyCompletions" FROM completions_cte) AS "dailyCompletions",
      (SELECT "restDates" FROM rest_days_cte) AS "restDates",
      (SELECT "freezes" FROM freezes_cte) AS "freezes"
  `;

  const data = rows[0] ?? {};
  const dailyTarget = Number(data.dailyTarget ?? 3);
  const dailyCompletions = data.dailyCompletions ?? [];
  const restDates = data.restDates ?? [];
  const allFreezes = data.freezes ?? [];

  const completionMap = new Map();
  for (const item of dailyCompletions) {
    completionMap.set(item.date, Number(item.count));
  }

  const restSet = new Set(restDates);
  const freezeSet = new Set(allFreezes.map((f) => f.freezeDate));
  const freezesUsedThisMonth = allFreezes.filter((f) => f.monthKey === monthKey).length;

  const completedToday = completionMap.get(istDate) ?? 0;
  const requiredToday =
    isISTWeekend(istDate) || restSet.has(istDate) ? 0 : dailyTarget;

  // Total qualifying days: weekdays meeting dailyTarget + weekends with at least 1 completion
  let totalQualifyingDays = 0;
  for (const [dateStr, count] of completionMap.entries()) {
    if (isISTWeekend(dateStr)) {
      if (count > 0) totalQualifyingDays += 1;
    } else if (count >= dailyTarget) {
      totalQualifyingDays += 1;
    }
  }

  // Determine earliest relevant date to bound forward/backward walks
  const allCandidateDates = [
    ...completionMap.keys(),
    ...restSet,
    ...freezeSet,
  ].sort();
  const earliestDate = allCandidateDates[0];

  if (!earliestDate) {
    return {
      currentStreak: 0,
      longestStreak: 0,
      totalQualifyingDays: 0,
      completedToday,
      requiredToday,
      freezes: {
        used: freezesUsedThisMonth,
        remaining: Math.max(0, MONTHLY_FREEZE_LIMIT - freezesUsedThisMonth),
        limit: MONTHLY_FREEZE_LIMIT,
      },
    };
  }

  // 1. Compute longestStreak by walking forward from earliestDate to istDate
  let longestStreak = 0;
  let runningStreak = 0;
  let cursor = earliestDate;
  while (cursor <= istDate) {
    const count = completionMap.get(cursor) ?? 0;
    const weekend = isISTWeekend(cursor);

    if (weekend) {
      if (count > 0) {
        runningStreak += 1;
      }
      // Weekend with 0 tasks never breaks streak
    } else if (count >= dailyTarget) {
      runningStreak += 1;
    } else if (restSet.has(cursor) || freezeSet.has(cursor)) {
      // Bridged without incrementing or breaking
    } else if (cursor !== istDate) {
      // Missed weekday (past day) breaks the streak
      runningStreak = 0;
    }

    if (runningStreak > longestStreak) {
      longestStreak = runningStreak;
    }
    cursor = addISTDays(cursor, 1);
  }

  // 2. Compute currentStreak by walking backwards from istDate
  let currentStreak = 0;
  const todayCount = completionMap.get(istDate) ?? 0;
  const todayQualifies = isISTWeekend(istDate)
    ? todayCount > 0
    : todayCount >= dailyTarget;

  if (todayQualifies) {
    currentStreak += 1;
  }

  let backCursor = addISTDays(istDate, -1);
  while (backCursor >= earliestDate) {
    const count = completionMap.get(backCursor) ?? 0;
    const weekend = isISTWeekend(backCursor);

    if (weekend) {
      if (count > 0) {
        currentStreak += 1;
      }
      // Weekends never break a streak
    } else if (count >= dailyTarget) {
      currentStreak += 1;
    } else if (restSet.has(backCursor) || freezeSet.has(backCursor)) {
      // Rest day or freeze bridges the streak without breaking
    } else {
      break;
    }

    backCursor = addISTDays(backCursor, -1);
  }

  return {
    currentStreak,
    longestStreak: Math.max(longestStreak, currentStreak),
    totalQualifyingDays,
    completedToday,
    requiredToday,
    freezes: {
      used: freezesUsedThisMonth,
      remaining: Math.max(0, MONTHLY_FREEZE_LIMIT - freezesUsedThisMonth),
      limit: MONTHLY_FREEZE_LIMIT,
    },
  };
}

/**
 * Evaluates missed Mon–Fri days in the current IST month (strictly before istDate
 * and strictly after the user's earliest completed task) and inserts up to 4 StreakFreeze
 * rows per monthKey. MUST only be called inside mutation handlers, never in GET requests.
 */
export async function evaluateAndApplyFreezes(istDate = getISTDateString()) {
  const monthKey = getISTMonthKey(istDate);
  const monthStart = `${monthKey}-01`;
  const yesterday = addISTDays(istDate, -1);

  if (yesterday < monthStart) {
    return { applied: [], remaining: MONTHLY_FREEZE_LIMIT };
  }

  const rows = await prisma.$queryRaw`
    WITH settings_cte AS (
      SELECT COALESCE(
        (SELECT "dailyTarget" FROM "AppSettings" WHERE "id" = 'default' LIMIT 1),
        3
      )::int AS "dailyTarget"
    ),
    earliest_cte AS (
      SELECT MIN(TO_CHAR(t."completedAt" + INTERVAL '330 minutes', 'YYYY-MM-DD')) AS "earliestDate"
      FROM "RoadmapTask" t
      WHERE t."isCompleted" = true AND t."completedAt" IS NOT NULL
    ),
    month_completions AS (
      SELECT
        COALESCE(
          json_agg(
            json_build_object('date', c."date", 'count', c."count")
          ) FILTER (WHERE c."date" IS NOT NULL),
          '[]'::json
        ) AS "completions"
      FROM (
        SELECT
          TO_CHAR(t."completedAt" + INTERVAL '330 minutes', 'YYYY-MM-DD') AS "date",
          COUNT(*)::int AS "count"
        FROM "RoadmapTask" t
        WHERE t."isCompleted" = true
          AND t."completedAt" IS NOT NULL
          AND TO_CHAR(t."completedAt" + INTERVAL '330 minutes', 'YYYY-MM-DD') BETWEEN ${monthStart} AND ${yesterday}
        GROUP BY 1
      ) c
    ),
    month_rest AS (
      SELECT
        COALESCE(
          json_agg(prd."restDate") FILTER (WHERE prd."restDate" IS NOT NULL),
          '[]'::json
        ) AS "restDates"
      FROM "PlannedRestDay" prd
      WHERE prd."restDate" BETWEEN ${monthStart} AND ${yesterday}
    ),
    month_freezes AS (
      SELECT
        COALESCE(
          json_agg(sf."freezeDate") FILTER (WHERE sf."freezeDate" IS NOT NULL),
          '[]'::json
        ) AS "freezeDates"
      FROM "StreakFreeze" sf
      WHERE sf."monthKey" = ${monthKey}
    )
    SELECT
      (SELECT "dailyTarget" FROM settings_cte) AS "dailyTarget",
      (SELECT "earliestDate" FROM earliest_cte) AS "earliestDate",
      (SELECT "completions" FROM month_completions) AS "completions",
      (SELECT "restDates" FROM month_rest) AS "restDates",
      (SELECT "freezeDates" FROM month_freezes) AS "freezeDates"
  `;

  const state = rows[0] ?? {};
  const earliestDate = state.earliestDate;

  // Do not consume freezes before the user has any completed task activity
  if (!earliestDate || earliestDate >= yesterday) {
    const existingCount = (state.freezeDates ?? []).length;
    return {
      applied: [],
      remaining: Math.max(0, MONTHLY_FREEZE_LIMIT - existingCount),
    };
  }

  const dailyTarget = Number(state.dailyTarget ?? 3);
  const completionMap = new Map(
    (state.completions ?? []).map((item) => [item.date, Number(item.count)])
  );
  const restSet = new Set(state.restDates ?? []);
  const existingFreezes = new Set(state.freezeDates ?? []);

  let availableSlots = Math.max(0, MONTHLY_FREEZE_LIMIT - existingFreezes.size);
  if (availableSlots === 0) {
    return { applied: [], remaining: 0 };
  }

  const evaluationStart =
    earliestDate > monthStart ? addISTDays(earliestDate, 1) : monthStart;

  const toInsert = [];
  let cursor = evaluationStart;
  while (cursor <= yesterday && availableSlots > 0) {
    if (!isISTWeekend(cursor)) {
      const count = completionMap.get(cursor) ?? 0;
      if (
        count < dailyTarget &&
        !restSet.has(cursor) &&
        !existingFreezes.has(cursor)
      ) {
        toInsert.push({
          freezeDate: cursor,
          monthKey,
          reason: 'Auto-applied weekday streak protection',
        });
        existingFreezes.add(cursor);
        availableSlots -= 1;
      }
    }
    cursor = addISTDays(cursor, 1);
  }

  if (toInsert.length > 0) {
    await prisma.streakFreeze.createMany({
      data: toInsert,
      skipDuplicates: true,
    });
  }

  return {
    applied: toInsert.map((item) => item.freezeDate),
    remaining: availableSlots,
  };
}

export default {
  MONTHLY_FREEZE_LIMIT,
  getStreakSummary,
  evaluateAndApplyFreezes,
};
