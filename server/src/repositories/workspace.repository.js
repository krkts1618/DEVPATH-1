import prisma from '../config/prisma.js';

/**
 * Fetches the entire Today Workspace in a single PostgreSQL CTE round-trip.
 * Strictly read-only: never performs writes inside GET paths.
 */
export async function getTodayWorkspace(istDate) {
  const rows = await prisma.$queryRaw`
    WITH settings_cte AS (
      SELECT
        "dailyTarget",
        "theme",
        "accentColor",
        "quietHoursStart",
        "quietHoursEnd"
      FROM "AppSettings"
      WHERE "id" = 'default'
      LIMIT 1
    ),
    roadmap_stats AS (
      SELECT
        r."id",
        r."categoryId",
        c."name" AS "categoryName",
        c."slug" AS "categorySlug",
        r."title",
        r."description",
        r."durationDays",
        r."dailyTargetMinutes",
        r."status",
        r."startDate",
        r."sortOrder",
        COUNT(d."id")::int AS "totalDays",
        COUNT(d."id") FILTER (WHERE d."isCompleted" = true)::int AS "completedDays"
      FROM "Roadmap" r
      JOIN "Category" c ON c."id" = r."categoryId"
      LEFT JOIN "RoadmapDay" d ON d."roadmapId" = r."id"
      WHERE r."status" = 'active'
      GROUP BY r."id", c."id"
    ),
    next_days AS (
      SELECT DISTINCT ON (d."roadmapId")
        d."id",
        d."roadmapId",
        d."moduleId",
        m."title" AS "moduleTitle",
        d."dayNumber",
        d."title",
        d."estimatedMinutes",
        d."isCompleted",
        d."completedDate",
        d."postponedToDate"
      FROM "RoadmapDay" d
      JOIN "Roadmap" r ON r."id" = d."roadmapId"
      JOIN "Module" m ON m."id" = d."moduleId"
      WHERE r."status" = 'active'
        AND ((d."isCompleted" = true AND d."completedDate" = ${istDate}) OR d."isCompleted" = false)
      ORDER BY
        d."roadmapId",
        CASE WHEN d."isCompleted" = true AND d."completedDate" = ${istDate} THEN 0 ELSE 1 END ASC,
        CASE WHEN d."isCompleted" = true AND d."completedDate" = ${istDate} THEN -d."dayNumber" ELSE d."dayNumber" END ASC
    ),
    next_day_tasks AS (
      SELECT
        t."roadmapDayId",
        BOOL_OR(
          t."isCompleted" = false
          AND (t."scheduledDate" < ${istDate} OR t."carryForwardCount" > 0)
        ) AS "hasCarriedForwardTasks",
        COALESCE(
          json_agg(
            json_build_object(
              'id', t."id",
              'roadmapId', t."roadmapId",
              'roadmapDayId', t."roadmapDayId",
              'title', t."title",
              'description', t."description",
              'taskType', t."taskType",
              'estimatedMinutes', t."estimatedMinutes",
              'isCompleted', t."isCompleted",
              'completedAt', t."completedAt",
              'scheduledDate', t."scheduledDate",
              'carryForwardCount', t."carryForwardCount",
              'isCarriedForward', (
                t."isCompleted" = false
                AND (t."scheduledDate" < ${istDate} OR t."carryForwardCount" > 0)
              )
            )
            ORDER BY t."isCompleted" ASC, t."estimatedMinutes" DESC, t."title" ASC
          ) FILTER (WHERE t."id" IS NOT NULL),
          '[]'::json
        ) AS "tasks"
      FROM "RoadmapTask" t
      JOIN next_days nd ON nd."id" = t."roadmapDayId"
      GROUP BY t."roadmapDayId"
    ),
    active_roadmaps_cte AS (
      SELECT
        COALESCE(
          json_agg(
            json_build_object(
              'id', rs."id",
              'categoryId', rs."categoryId",
              'categoryName', rs."categoryName",
              'categorySlug', rs."categorySlug",
              'title', rs."title",
              'description', rs."description",
              'durationDays', rs."durationDays",
              'dailyTargetMinutes', rs."dailyTargetMinutes",
              'status', rs."status",
              'startDate', rs."startDate",
              'sortOrder', rs."sortOrder",
              'totalDays', rs."totalDays",
              'completedDays', rs."completedDays",
              'progressPercent', CASE
                WHEN rs."totalDays" > 0 THEN ROUND((rs."completedDays"::numeric / rs."totalDays"::numeric) * 100, 1)::float
                ELSE 0
              END,
              'nextDay', CASE
                WHEN nd."id" IS NOT NULL THEN json_build_object(
                  'id', nd."id",
                  'moduleId', nd."moduleId",
                  'moduleTitle', nd."moduleTitle",
                  'dayNumber', nd."dayNumber",
                  'nextDayNumber', nd."dayNumber" + 1,
                  'hasNextDay', (nd."dayNumber" < rs."totalDays"),
                  'title', nd."title",
                  'estimatedMinutes', nd."estimatedMinutes",
                  'isCompleted', nd."isCompleted",
                  'completedDate', nd."completedDate",
                  'postponedToDate', nd."postponedToDate",
                  'isCompletedToday', (nd."isCompleted" = true AND nd."completedDate" = ${istDate}),
                  'isCarriedForward', COALESCE(ndt."hasCarriedForwardTasks", false),
                  'tasks', COALESCE(ndt."tasks", '[]'::json)
                )
                ELSE NULL
              END
            )
            ORDER BY rs."sortOrder" ASC, rs."title" ASC
          ) FILTER (WHERE rs."id" IS NOT NULL),
          '[]'::json
        ) AS "activeRoadmaps"
      FROM roadmap_stats rs
      LEFT JOIN next_days nd ON nd."roadmapId" = rs."id"
      LEFT JOIN next_day_tasks ndt ON ndt."roadmapDayId" = nd."id"
    ),
    personal_tasks_cte AS (
      SELECT
        COALESCE(
          json_agg(
            json_build_object(
              'id', pt."id",
              'title', pt."title",
              'scheduledDate', pt."scheduledDate",
              'priority', pt."priority",
              'isCompleted', pt."isCompleted",
              'completedAt', pt."completedAt"
            )
            ORDER BY pt."isCompleted" ASC, pt."title" ASC
          ) FILTER (WHERE pt."id" IS NOT NULL),
          '[]'::json
        ) AS "personalTasks"
      FROM "PersonalTask" pt
      WHERE pt."scheduledDate" = ${istDate}
    ),
    rest_day_cte AS (
      SELECT EXISTS (
        SELECT 1 FROM "PlannedRestDay" prd WHERE prd."restDate" = ${istDate}
      ) AS "isRestDay"
    ),
    due_revisions_cte AS (
      SELECT COUNT(*)::int AS "dueRevisionsCount"
      FROM "RevisionSchedule" rs
      WHERE rs."nextReviewDate" <= ${istDate}
    ),
    recent_completions_cte AS (
      SELECT
        COALESCE(
          json_agg(rc) FILTER (WHERE rc."id" IS NOT NULL),
          '[]'::json
        ) AS "recentCompletions"
      FROM (
        SELECT
          t."id",
          t."title",
          t."taskType",
          t."completedAt",
          t."scheduledDate",
          t."roadmapId",
          r."title" AS "roadmapTitle",
          d."dayNumber",
          d."title" AS "dayTitle"
        FROM "RoadmapTask" t
        JOIN "Roadmap" r ON r."id" = t."roadmapId"
        JOIN "RoadmapDay" d ON d."id" = t."roadmapDayId"
        WHERE t."isCompleted" = true AND t."completedAt" IS NOT NULL
        ORDER BY t."completedAt" DESC
        LIMIT 8
      ) rc
    ),
    today_potd_cte AS (
      SELECT
        json_build_object(
          'potdId', dp."id",
          'istDate', dp."istDate",
          'isCompleted', dp."isCompleted",
          'completedAt', dp."completedAt",
          'sourceReason', dp."sourceReason",
          'problem', json_build_object(
            'id', p."id",
            'title', p."title",
            'platform', p."platform",
            'problemUrl', p."problemUrl",
            'difficulty', p."difficulty",
            'pattern', p."pattern",
            'status', p."status",
            'language', p."language",
            'solutionCode', p."solutionCode",
            'approachNotes', p."approachNotes",
            'timeComplexity', p."timeComplexity",
            'spaceComplexity', p."spaceComplexity",
            'masteryLevel', p."masteryLevel",
            'solveCount', p."solveCount",
            'lastPracticedDate', p."lastPracticedDate"
          )
        ) AS "todayPotd"
      FROM "DailyPotd" dp
      JOIN "DsaProblem" p ON p."id" = dp."problemId"
      WHERE dp."istDate" = ${istDate}
      ORDER BY dp."createdAt" ASC
      LIMIT 1
    ),
    active_project_cte AS (
      SELECT
        json_build_object(
          'id', proj."id",
          'title', proj."title",
          'description', proj."description",
          'status', proj."status",
          'techStack', COALESCE(to_json(proj."techStack"), '[]'::json),
          'roadmapId', proj."roadmapId",
          'githubUrl', proj."githubUrl",
          'liveUrl', proj."liveUrl",
          'milestonesTotal', COALESCE(ms."total", 0),
          'milestonesCompleted', COALESCE(ms."completed", 0),
          'tasksTotal', COALESCE(ts."total", 0),
          'tasksCompleted', COALESCE(ts."completed", 0),
          'weightedProgress', CASE
            WHEN COALESCE(ms."total", 0) > 0 AND COALESCE(ts."total", 0) > 0 THEN
              ROUND(((ms."completed"::numeric / ms."total"::numeric) * 0.5 + (ts."completed"::numeric / ts."total"::numeric) * 0.5) * 100)::int
            WHEN COALESCE(ms."total", 0) > 0 THEN
              ROUND((ms."completed"::numeric / ms."total"::numeric) * 100)::int
            WHEN COALESCE(ts."total", 0) > 0 THEN
              ROUND((ts."completed"::numeric / ts."total"::numeric) * 100)::int
            ELSE 0
          END,
          'nextTask', nt."task"
        ) AS "activeProject"
      FROM (
        SELECT *
        FROM "Project"
        WHERE "status" = 'in_progress'
        ORDER BY "updatedAt" DESC
        LIMIT 1
      ) proj
      LEFT JOIN LATERAL (
        SELECT
          COUNT(*)::int AS "total",
          COUNT(*) FILTER (WHERE m."isCompleted" = true)::int AS "completed"
        FROM "ProjectMilestone" m
        WHERE m."projectId" = proj."id"
      ) ms ON true
      LEFT JOIN LATERAL (
        SELECT
          COUNT(*)::int AS "total",
          COUNT(*) FILTER (WHERE pt."isCompleted" = true)::int AS "completed"
        FROM "ProjectTask" pt
        WHERE pt."projectId" = proj."id"
      ) ts ON true
      LEFT JOIN LATERAL (
        SELECT
          json_build_object(
            'id', pt."id",
            'title', pt."title",
            'isCompleted', pt."isCompleted",
            'estimatedMinutes', pt."estimatedMinutes"
          ) AS "task"
        FROM "ProjectTask" pt
        WHERE pt."projectId" = proj."id"
          AND pt."isCompleted" = false
        ORDER BY pt."sortOrder" ASC, pt."title" ASC
        LIMIT 1
      ) nt ON true
    )
    SELECT
      COALESCE(
        (SELECT row_to_json(s) FROM settings_cte s),
        json_build_object(
          'dailyTarget', 3,
          'theme', 'dark',
          'accentColor', 'forest',
          'quietHoursStart', NULL,
          'quietHoursEnd', NULL
        )
      ) AS "settings",
      (SELECT "activeRoadmaps" FROM active_roadmaps_cte) AS "activeRoadmaps",
      (SELECT "personalTasks" FROM personal_tasks_cte) AS "personalTasks",
      (SELECT "isRestDay" FROM rest_day_cte) AS "isRestDay",
      (SELECT "dueRevisionsCount" FROM due_revisions_cte) AS "dueRevisionsCount",
      (SELECT "recentCompletions" FROM recent_completions_cte) AS "recentCompletions",
      (SELECT "todayPotd" FROM today_potd_cte) AS "todayPotd",
      (SELECT "activeProject" FROM active_project_cte) AS "activeProject"
  `;

  const row = rows[0] ?? {};

  return {
    istDate,
    settings: row.settings ?? {
      dailyTarget: 3,
      theme: 'dark',
      accentColor: 'forest',
      quietHoursStart: null,
      quietHoursEnd: null,
    },
    activeRoadmaps: row.activeRoadmaps ?? [],
    personalTasks: row.personalTasks ?? [],
    isRestDay: Boolean(row.isRestDay),
    dueRevisionsCount: Number(row.dueRevisionsCount ?? 0),
    recentCompletions: row.recentCompletions ?? [],
    todayPotd: row.todayPotd ?? null,
    activeProject: row.activeProject ?? null,
  };
}

export default {
  getTodayWorkspace,
};
