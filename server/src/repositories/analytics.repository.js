import prisma from '../config/prisma.js';
import { addISTDays, getISTDateString } from '../utils/istDate.util.js';

const PRESET_DAYS = {
  '7d': 6,
  '30d': 29,
  '90d': 89,
  '6m': 179,
  '12m': 364,
};

export function resolveAnalyticsRange({ range = '30d', startDate, endDate }) {
  const todayIST = getISTDateString();

  if (startDate && endDate) {
    return {
      preset: 'custom',
      startDate: startDate <= endDate ? startDate : endDate,
      endDate: startDate <= endDate ? endDate : startDate,
    };
  }

  if (range === 'all') {
    return {
      preset: 'all',
      startDate: '1970-01-01',
      endDate: todayIST,
    };
  }

  const offsetDays = PRESET_DAYS[range] ?? PRESET_DAYS['30d'];
  return {
    preset: PRESET_DAYS[range] !== undefined ? range : '30d',
    startDate: addISTDays(todayIST, -offsetDays),
    endDate: todayIST,
  };
}

/**
 * Executes a single PostgreSQL CTE query with FILTER (WHERE ...) and GROUP BY
 * across RoadmapTask, StudySession, and DsaProblem.
 */
export async function getAnalyticsData({ range = '30d', startDate, endDate }) {
  const resolved = resolveAnalyticsRange({ range, startDate, endDate });
  const rangeStart = resolved.startDate;
  const rangeEnd = resolved.endDate;

  const rows = await prisma.$queryRaw`
    WITH task_daily AS (
      SELECT
        TO_CHAR(t."completedAt" + INTERVAL '330 minutes', 'YYYY-MM-DD') AS "date",
        COUNT(*)::int AS "tasksCompleted",
        COUNT(*) FILTER (WHERE t."taskType" = 'study')::int AS "studyTasks",
        COUNT(*) FILTER (WHERE t."taskType" = 'practice')::int AS "practiceTasks",
        COUNT(*) FILTER (WHERE t."taskType" = 'project')::int AS "projectTasks",
        COUNT(*) FILTER (WHERE t."taskType" = 'vocab')::int AS "vocabTasks"
      FROM "RoadmapTask" t
      WHERE t."isCompleted" = true
        AND t."completedAt" IS NOT NULL
        AND TO_CHAR(t."completedAt" + INTERVAL '330 minutes', 'YYYY-MM-DD') BETWEEN ${rangeStart} AND ${rangeEnd}
      GROUP BY 1
    ),
    study_daily AS (
      SELECT
        s."istDate" AS "date",
        COUNT(*) FILTER (WHERE s."status" = 'completed')::int AS "sessionsCompleted",
        ROUND(COALESCE(SUM(s."durationSeconds") FILTER (WHERE s."status" = 'completed'), 0) / 60.0, 1)::float AS "studyMinutes"
      FROM "StudySession" s
      WHERE s."istDate" BETWEEN ${rangeStart} AND ${rangeEnd}
      GROUP BY s."istDate"
    ),
    dsa_daily AS (
      SELECT
        p."solvedAt" AS "date",
        COUNT(*)::int AS "dsaSolved",
        COUNT(*) FILTER (WHERE p."difficulty" = 'Easy')::int AS "easySolved",
        COUNT(*) FILTER (WHERE p."difficulty" = 'Medium')::int AS "mediumSolved",
        COUNT(*) FILTER (WHERE p."difficulty" = 'Hard')::int AS "hardSolved"
      FROM "DsaProblem" p
      WHERE p."solvedAt" BETWEEN ${rangeStart} AND ${rangeEnd}
      GROUP BY p."solvedAt"
    ),
    all_dates AS (
      SELECT "date" FROM task_daily
      UNION
      SELECT "date" FROM study_daily
      UNION
      SELECT "date" FROM dsa_daily
    ),
    daily_series_cte AS (
      SELECT
        COALESCE(
          json_agg(
            json_build_object(
              'date', d."date",
              'tasksCompleted', COALESCE(td."tasksCompleted", 0),
              'studyMinutes', COALESCE(sd."studyMinutes", 0),
              'sessionsCompleted', COALESCE(sd."sessionsCompleted", 0),
              'dsaSolved', COALESCE(dd."dsaSolved", 0)
            )
            ORDER BY d."date" ASC
          ) FILTER (WHERE d."date" IS NOT NULL),
          '[]'::json
        ) AS "dailySeries"
      FROM all_dates d
      LEFT JOIN task_daily td ON td."date" = d."date"
      LEFT JOIN study_daily sd ON sd."date" = d."date"
      LEFT JOIN dsa_daily dd ON dd."date" = d."date"
    ),
    task_summary AS (
      SELECT
        COUNT(*) FILTER (
          WHERE t."isCompleted" = true
            AND t."completedAt" IS NOT NULL
            AND TO_CHAR(t."completedAt" + INTERVAL '330 minutes', 'YYYY-MM-DD') BETWEEN ${rangeStart} AND ${rangeEnd}
        )::int AS "tasksCompleted",
        COUNT(*) FILTER (
          WHERE t."scheduledDate" BETWEEN ${rangeStart} AND ${rangeEnd}
        )::int AS "tasksScheduled"
      FROM "RoadmapTask" t
    ),
    task_type_breakdown AS (
      SELECT
        COALESCE(
          json_agg(
            json_build_object(
              'taskType', tt."taskType",
              'completed', tt."completed",
              'totalScheduled', tt."totalScheduled"
            )
            ORDER BY tt."completed" DESC, tt."taskType" ASC
          ) FILTER (WHERE tt."taskType" IS NOT NULL),
          '[]'::json
        ) AS "tasksByType"
      FROM (
        SELECT
          t."taskType",
          COUNT(*) FILTER (
            WHERE t."isCompleted" = true
              AND t."completedAt" IS NOT NULL
              AND TO_CHAR(t."completedAt" + INTERVAL '330 minutes', 'YYYY-MM-DD') BETWEEN ${rangeStart} AND ${rangeEnd}
          )::int AS "completed",
          COUNT(*) FILTER (
            WHERE t."scheduledDate" BETWEEN ${rangeStart} AND ${rangeEnd}
          )::int AS "totalScheduled"
        FROM "RoadmapTask" t
        GROUP BY t."taskType"
      ) tt
    ),
    study_summary AS (
      SELECT
        COUNT(*) FILTER (WHERE s."status" = 'completed')::int AS "focusSessionsCompleted",
        ROUND(COALESCE(SUM(s."durationSeconds") FILTER (WHERE s."status" = 'completed'), 0) / 60.0, 1)::float AS "studyMinutes"
      FROM "StudySession" s
      WHERE s."istDate" BETWEEN ${rangeStart} AND ${rangeEnd}
    ),
    study_mode_breakdown AS (
      SELECT
        COALESCE(
          json_agg(
            json_build_object(
              'mode', sm."mode",
              'sessions', sm."sessions",
              'totalMinutes', sm."totalMinutes"
            )
            ORDER BY sm."totalMinutes" DESC
          ) FILTER (WHERE sm."mode" IS NOT NULL),
          '[]'::json
        ) AS "studyByMode"
      FROM (
        SELECT
          s."mode",
          COUNT(*) FILTER (WHERE s."status" = 'completed')::int AS "sessions",
          ROUND(COALESCE(SUM(s."durationSeconds") FILTER (WHERE s."status" = 'completed'), 0) / 60.0, 1)::float AS "totalMinutes"
        FROM "StudySession" s
        WHERE s."istDate" BETWEEN ${rangeStart} AND ${rangeEnd}
        GROUP BY s."mode"
      ) sm
    ),
    study_task_breakdown AS (
      SELECT
        COALESCE(
          json_agg(
            json_build_object(
              'taskId', st."taskId",
              'taskTitle', st."taskTitle",
              'roadmapTitle', st."roadmapTitle",
              'sessions', st."sessions",
              'totalMinutes', st."totalMinutes"
            )
            ORDER BY st."totalMinutes" DESC
          ) FILTER (WHERE st."taskTitle" IS NOT NULL),
          '[]'::json
        ) AS "studyByTask"
      FROM (
        SELECT
          s."taskId",
          COALESCE(NULLIF(TRIM(s."taskTitle"), ''), NULLIF(TRIM(s."customTopic"), ''), r."title", 'General Focus') AS "taskTitle",
          MAX(r."title") AS "roadmapTitle",
          COUNT(*) FILTER (WHERE s."status" = 'completed')::int AS "sessions",
          ROUND(COALESCE(SUM(s."durationSeconds") FILTER (WHERE s."status" = 'completed'), 0) / 60.0, 1)::float AS "totalMinutes"
        FROM "StudySession" s
        LEFT JOIN "Roadmap" r ON r."id" = s."roadmapId"
        WHERE s."istDate" BETWEEN ${rangeStart} AND ${rangeEnd}
          AND s."status" = 'completed'
        GROUP BY s."taskId", COALESCE(NULLIF(TRIM(s."taskTitle"), ''), NULLIF(TRIM(s."customTopic"), ''), r."title", 'General Focus')
        ORDER BY "totalMinutes" DESC
        LIMIT 12
      ) st
    ),
    dsa_summary AS (
      SELECT
        COUNT(*)::int AS "dsaSolved",
        COUNT(*) FILTER (WHERE p."difficulty" = 'Easy')::int AS "dsaEasy",
        COUNT(*) FILTER (WHERE p."difficulty" = 'Medium')::int AS "dsaMedium",
        COUNT(*) FILTER (WHERE p."difficulty" = 'Hard')::int AS "dsaHard",
        COUNT(*) FILTER (WHERE p."needsResolve" = true)::int AS "dsaNeedsResolve"
      FROM "DsaProblem" p
      WHERE p."solvedAt" BETWEEN ${rangeStart} AND ${rangeEnd}
    ),
    dsa_pattern_breakdown AS (
      SELECT
        COALESCE(
          json_agg(
            json_build_object(
              'pattern', dp."pattern",
              'total', dp."total",
              'easy', dp."easy",
              'medium', dp."medium",
              'hard', dp."hard",
              'needsResolve', dp."needsResolve"
            )
            ORDER BY dp."total" DESC, dp."pattern" ASC
          ) FILTER (WHERE dp."pattern" IS NOT NULL),
          '[]'::json
        ) AS "dsaByPattern"
      FROM (
        SELECT
          p."pattern",
          COUNT(*)::int AS "total",
          COUNT(*) FILTER (WHERE p."difficulty" = 'Easy')::int AS "easy",
          COUNT(*) FILTER (WHERE p."difficulty" = 'Medium')::int AS "medium",
          COUNT(*) FILTER (WHERE p."difficulty" = 'Hard')::int AS "hard",
          COUNT(*) FILTER (WHERE p."needsResolve" = true)::int AS "needsResolve"
        FROM "DsaProblem" p
        WHERE p."solvedAt" BETWEEN ${rangeStart} AND ${rangeEnd}
        GROUP BY p."pattern"
      ) dp
    ),
    active_days_cte AS (
      SELECT COUNT(*)::int AS "activeDays" FROM all_dates
    ),
    roadmap_breakdown_cte AS (
      SELECT
        COALESCE(
          json_agg(
            json_build_object(
              'id', rb."id",
              'title', rb."title",
              'status', rb."status",
              'totalDays', rb."totalDays",
              'completedDays', rb."completedDays",
              'totalTasks', rb."totalTasks",
              'completedTasks', rb."completedTasks",
              'progressPercent', CASE
                WHEN rb."totalDays" > 0 THEN ROUND((rb."completedDays"::numeric / rb."totalDays"::numeric) * 100, 1)::float
                ELSE 0
              END
            )
            ORDER BY rb."sortOrder" ASC, rb."title" ASC
          ) FILTER (WHERE rb."id" IS NOT NULL),
          '[]'::json
        ) AS "roadmapBreakdown"
      FROM (
        SELECT
          r."id",
          r."title",
          r."status",
          r."sortOrder",
          COUNT(DISTINCT d."id")::int AS "totalDays",
          COUNT(DISTINCT d."id") FILTER (WHERE d."isCompleted" = true)::int AS "completedDays",
          COUNT(DISTINCT t."id")::int AS "totalTasks",
          COUNT(DISTINCT t."id") FILTER (WHERE t."isCompleted" = true)::int AS "completedTasks"
        FROM "Roadmap" r
        LEFT JOIN "RoadmapDay" d ON d."roadmapId" = r."id"
        LEFT JOIN "RoadmapTask" t ON t."roadmapId" = r."id"
        GROUP BY r."id"
      ) rb
    )
    SELECT
      json_build_object(
        'tasksCompleted', ts."tasksCompleted",
        'tasksScheduled', ts."tasksScheduled",
        'focusSessionsCompleted', ss."focusSessionsCompleted",
        'studyMinutes', ss."studyMinutes",
        'dsaSolved', ds."dsaSolved",
        'dsaEasy', ds."dsaEasy",
        'dsaMedium', ds."dsaMedium",
        'dsaHard', ds."dsaHard",
        'dsaNeedsResolve', ds."dsaNeedsResolve",
        'activeDays', ad."activeDays"
      ) AS "summary",
      (SELECT "dailySeries" FROM daily_series_cte) AS "dailySeries",
      (SELECT "tasksByType" FROM task_type_breakdown) AS "tasksByType",
      (SELECT "studyByMode" FROM study_mode_breakdown) AS "studyByMode",
      (SELECT "studyByTask" FROM study_task_breakdown) AS "studyByTask",
      (SELECT "dsaByPattern" FROM dsa_pattern_breakdown) AS "dsaByPattern",
      (SELECT "roadmapBreakdown" FROM roadmap_breakdown_cte) AS "roadmapBreakdown"
    FROM task_summary ts
    CROSS JOIN study_summary ss
    CROSS JOIN dsa_summary ds
    CROSS JOIN active_days_cte ad
  `;

  const row = rows[0] ?? {};

  return {
    range: resolved,
    summary: row.summary ?? {
      tasksCompleted: 0,
      tasksScheduled: 0,
      focusSessionsCompleted: 0,
      studyMinutes: 0,
      dsaSolved: 0,
      dsaEasy: 0,
      dsaMedium: 0,
      dsaHard: 0,
      dsaNeedsResolve: 0,
      activeDays: 0,
    },
    dailySeries: row.dailySeries ?? [],
    tasksByType: row.tasksByType ?? [],
    studyByMode: row.studyByMode ?? [],
    studyByTask: row.studyByTask ?? [],
    dsaByPattern: row.dsaByPattern ?? [],
    roadmapBreakdown: row.roadmapBreakdown ?? [],
  };
}

/**
 * Single PostgreSQL CTE returning 365 IST calendar days ending at todayIST
 * with RoadmapTask, PersonalTask, DailyPotd, StudySession, StreakFreeze, and PlannedRestDay data.
 */
export async function getActivityHeatmap(todayIST = getISTDateString()) {
  const startDate = addISTDays(todayIST, -364);

  const days = await prisma.$queryRaw`
    WITH date_series AS (
      SELECT TO_CHAR(gs::date, 'YYYY-MM-DD') AS "date"
      FROM generate_series(${startDate}::date, ${todayIST}::date, INTERVAL '1 day') AS gs
    ),
    roadmap_daily AS (
      SELECT
        TO_CHAR(t."completedAt" + INTERVAL '330 minutes', 'YYYY-MM-DD') AS "date",
        COUNT(*)::int AS "cnt"
      FROM "RoadmapTask" t
      WHERE t."isCompleted" = true
        AND t."completedAt" IS NOT NULL
        AND TO_CHAR(t."completedAt" + INTERVAL '330 minutes', 'YYYY-MM-DD') BETWEEN ${startDate} AND ${todayIST}
      GROUP BY 1
    ),
    personal_daily AS (
      SELECT
        TO_CHAR(pt."completedAt" + INTERVAL '330 minutes', 'YYYY-MM-DD') AS "date",
        COUNT(*)::int AS "cnt"
      FROM "PersonalTask" pt
      WHERE pt."isCompleted" = true
        AND pt."completedAt" IS NOT NULL
        AND TO_CHAR(pt."completedAt" + INTERVAL '330 minutes', 'YYYY-MM-DD') BETWEEN ${startDate} AND ${todayIST}
      GROUP BY 1
    ),
    potd_daily AS (
      SELECT
        dp."istDate" AS "date",
        BOOL_OR(dp."isCompleted") AS "potdSolved"
      FROM "DailyPotd" dp
      WHERE dp."isCompleted" = true
        AND dp."istDate" BETWEEN ${startDate} AND ${todayIST}
      GROUP BY dp."istDate"
    ),
    focus_daily AS (
      SELECT
        s."istDate" AS "date",
        FLOOR(COALESCE(SUM(s."durationSeconds"), 0) / 60.0)::int AS "focusMinutes"
      FROM "StudySession" s
      WHERE s."status" = 'completed'
        AND s."istDate" BETWEEN ${startDate} AND ${todayIST}
      GROUP BY s."istDate"
    )
    SELECT
      ds."date",
      (COALESCE(rd."cnt", 0) + COALESCE(pd."cnt", 0))::int AS "tasksCount",
      COALESCE(pdd."potdSolved", false) AS "potdSolved",
      COALESCE(fd."focusMinutes", 0)::int AS "focusMinutes",
      (
        COALESCE(rd."cnt", 0)
        + COALESCE(pd."cnt", 0)
        + CASE WHEN COALESCE(pdd."potdSolved", false) THEN 2 ELSE 0 END
        + FLOOR(COALESCE(fd."focusMinutes", 0) / 25.0)::int
      )::int AS "score",
      (sf."freezeDate" IS NOT NULL) AS "isFreeze",
      (prd."restDate" IS NOT NULL) AS "isRestDay"
    FROM date_series ds
    LEFT JOIN roadmap_daily rd ON rd."date" = ds."date"
    LEFT JOIN personal_daily pd ON pd."date" = ds."date"
    LEFT JOIN potd_daily pdd ON pdd."date" = ds."date"
    LEFT JOIN focus_daily fd ON fd."date" = ds."date"
    LEFT JOIN "StreakFreeze" sf ON sf."freezeDate" = ds."date"
    LEFT JOIN "PlannedRestDay" prd ON prd."restDate" = ds."date"
    ORDER BY ds."date" ASC
  `;

  let totalActiveDays = 0;
  let maxStreak = 0;
  let runningStreak = 0;

  for (const day of days) {
    const hasActivity = Number(day.score) > 0;
    if (hasActivity) {
      totalActiveDays += 1;
      runningStreak += 1;
      if (runningStreak > maxStreak) {
        maxStreak = runningStreak;
      }
    } else if (day.isFreeze || day.isRestDay) {
      // Freeze/rest preserves running streak without breaking it
    } else {
      runningStreak = 0;
    }
  }

  return {
    startDate,
    endDate: todayIST,
    totalActiveDays,
    maxStreak,
    days,
  };
}

export default {
  resolveAnalyticsRange,
  getAnalyticsData,
  getActivityHeatmap,
};
