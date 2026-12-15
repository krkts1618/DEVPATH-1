import { Router } from 'express';
import { z } from 'zod';
import prisma from '../config/prisma.js';
import { AppError, asyncHandler } from '../middleware/error.middleware.js';
import {
  validateBody,
  validateParams,
  validateQuery,
} from '../middleware/validate.middleware.js';
import {
  addISTDays,
  getISTDateString,
  getISTMonthKey,
  getISTMonthRange,
  IST_DATE_REGEX,
  IST_MONTH_REGEX,
} from '../utils/istDate.util.js';
import queryCache, { CACHE_PREFIXES } from '../utils/queryCache.js';

const router = Router();

const rangeQuerySchema = z.object({
  start: z.string().regex(IST_DATE_REGEX, 'start must be YYYY-MM-DD').optional(),
  end: z.string().regex(IST_DATE_REGEX, 'end must be YYYY-MM-DD').optional(),
});

const monthQuerySchema = z.object({
  month: z.string().regex(IST_MONTH_REGEX, 'month must be YYYY-MM').optional(),
});

const uuidParamsSchema = z.object({
  id: z.string().uuid('Invalid reminder ID'),
});

const createReminderSchema = z.object({
  title: z.string().trim().min(1).max(200),
  timeOfDay: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'timeOfDay must be HH:mm (24h)'),
  daysOfWeek: z.array(z.number().int().min(1).max(7)).min(1).max(7),
  isActive: z.boolean().optional().default(true),
});

const updateReminderSchema = createReminderSchema.partial();

function invalidateCalendarCaches() {
  queryCache.invalidatePrefix(CACHE_PREFIXES.CALENDAR);
}

/**
 * GET /api/calendar?start=YYYY-MM-DD&end=YYYY-MM-DD
 * Single PostgreSQL CTE returning scheduled roadmap tasks, personal tasks,
 * due revisions, planned rest days, streak freezes, and study minutes in range.
 */
router.get(
  '/',
  validateQuery(rangeQuerySchema),
  asyncHandler(async (req, res) => {
    const today = getISTDateString();
    const defaultRange = getISTMonthRange(getISTMonthKey(today));
    const startDate = req.validatedQuery.start || defaultRange.startDate;
    const endDate =
      req.validatedQuery.end ||
      (req.validatedQuery.start ? addISTDays(startDate, 30) : defaultRange.endDate);
    const cacheKey = `${CACHE_PREFIXES.CALENDAR}range:${startDate}:${endDate}`;

    const data = await queryCache.getOrSet(cacheKey, async () => {
      const rows = await prisma.$queryRaw`
        WITH roadmap_tasks_cte AS (
          SELECT
            COALESCE(
              json_agg(
                json_build_object(
                  'id', t."id",
                  'title', t."title",
                  'taskType', t."taskType",
                  'isCompleted', t."isCompleted",
                  'scheduledDate', t."scheduledDate",
                  'roadmapId', r."id",
                  'roadmapTitle', r."title",
                  'dayNumber', d."dayNumber",
                  'dayTitle', d."title"
                )
                ORDER BY t."scheduledDate" ASC, d."dayNumber" ASC
              ) FILTER (WHERE t."id" IS NOT NULL),
              '[]'::json
            ) AS "roadmapTasks"
          FROM "RoadmapTask" t
          JOIN "Roadmap" r ON r."id" = t."roadmapId"
          JOIN "RoadmapDay" d ON d."id" = t."roadmapDayId"
          WHERE r."status" = 'active'
            AND t."scheduledDate" BETWEEN ${startDate} AND ${endDate}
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
                  'isCompleted', pt."isCompleted"
                )
                ORDER BY pt."scheduledDate" ASC
              ) FILTER (WHERE pt."id" IS NOT NULL),
              '[]'::json
            ) AS "personalTasks"
          FROM "PersonalTask" pt
          WHERE pt."scheduledDate" BETWEEN ${startDate} AND ${endDate}
        ),
        revisions_cte AS (
          SELECT
            COALESCE(
              json_agg(
                json_build_object(
                  'id', rs."id",
                  'topicTitle', rs."topicTitle",
                  'sourceType', rs."sourceType",
                  'stage', rs."stage",
                  'nextReviewDate', rs."nextReviewDate"
                )
                ORDER BY rs."nextReviewDate" ASC
              ) FILTER (WHERE rs."id" IS NOT NULL),
              '[]'::json
            ) AS "dueRevisions"
          FROM "RevisionSchedule" rs
          WHERE rs."nextReviewDate" BETWEEN ${startDate} AND ${endDate}
        ),
        rest_days_cte AS (
          SELECT
            COALESCE(
              json_agg(
                json_build_object('id', prd."id", 'restDate', prd."restDate", 'note', prd."note")
                ORDER BY prd."restDate" ASC
              ) FILTER (WHERE prd."restDate" IS NOT NULL),
              '[]'::json
            ) AS "restDays"
          FROM "PlannedRestDay" prd
          WHERE prd."restDate" BETWEEN ${startDate} AND ${endDate}
        ),
        freezes_cte AS (
          SELECT
            COALESCE(
              json_agg(
                json_build_object('freezeDate', sf."freezeDate", 'reason', sf."reason")
                ORDER BY sf."freezeDate" ASC
              ) FILTER (WHERE sf."freezeDate" IS NOT NULL),
              '[]'::json
            ) AS "freezes"
          FROM "StreakFreeze" sf
          WHERE sf."freezeDate" BETWEEN ${startDate} AND ${endDate}
        )
        SELECT
          (SELECT "roadmapTasks" FROM roadmap_tasks_cte) AS "roadmapTasks",
          (SELECT "personalTasks" FROM personal_tasks_cte) AS "personalTasks",
          (SELECT "dueRevisions" FROM revisions_cte) AS "dueRevisions",
          (SELECT "restDays" FROM rest_days_cte) AS "restDays",
          (SELECT "freezes" FROM freezes_cte) AS "freezes"
      `;

      const row = rows[0] ?? {};
      return {
        startDate,
        endDate,
        roadmapTasks: row.roadmapTasks ?? [],
        personalTasks: row.personalTasks ?? [],
        dueRevisions: row.dueRevisions ?? [],
        restDays: row.restDays ?? [],
        freezes: row.freezes ?? [],
      };
    });

    res.json({ success: true, data });
  })
);

/**
 * GET /api/calendar/month?month=YYYY-MM
 * Single PostgreSQL CTE returning scheduled tasks, completed tasks, personal tasks,
 * planned rest days, streak freezes, study minutes, and reminders.
 */
router.get(
  '/month',
  validateQuery(monthQuerySchema),
  asyncHandler(async (req, res) => {
    const monthKey =
      req.validatedQuery.month || getISTMonthKey(getISTDateString());
    const cacheKey = `${CACHE_PREFIXES.CALENDAR}month:${monthKey}`;

    const data = await queryCache.getOrSet(cacheKey, async () => {
      const { startDate, endDate, daysInMonth } = getISTMonthRange(monthKey);

      const rows = await prisma.$queryRaw`
        WITH scheduled_cte AS (
          SELECT
            COALESCE(
              json_agg(
                json_build_object(
                  'date', s."scheduledDate",
                  'total', s."total",
                  'completed', s."completed"
                )
                ORDER BY s."scheduledDate" ASC
              ) FILTER (WHERE s."scheduledDate" IS NOT NULL),
              '[]'::json
            ) AS "scheduledByDay"
          FROM (
            SELECT
              t."scheduledDate",
              COUNT(*)::int AS "total",
              COUNT(*) FILTER (WHERE t."isCompleted" = true)::int AS "completed"
            FROM "RoadmapTask" t
            JOIN "Roadmap" r ON r."id" = t."roadmapId"
            WHERE r."status" = 'active'
              AND t."scheduledDate" BETWEEN ${startDate} AND ${endDate}
            GROUP BY t."scheduledDate"
          ) s
        ),
        completed_cte AS (
          SELECT
            COALESCE(
              json_agg(
                json_build_object(
                  'date', c."date",
                  'count', c."count"
                )
                ORDER BY c."date" ASC
              ) FILTER (WHERE c."date" IS NOT NULL),
              '[]'::json
            ) AS "completedByDay"
          FROM (
            SELECT
              TO_CHAR(t."completedAt" + INTERVAL '330 minutes', 'YYYY-MM-DD') AS "date",
              COUNT(*)::int AS "count"
            FROM "RoadmapTask" t
            WHERE t."isCompleted" = true
              AND t."completedAt" IS NOT NULL
              AND TO_CHAR(t."completedAt" + INTERVAL '330 minutes', 'YYYY-MM-DD') BETWEEN ${startDate} AND ${endDate}
            GROUP BY 1
          ) c
        ),
        personal_cte AS (
          SELECT
            COALESCE(
              json_agg(
                json_build_object(
                  'date', p."scheduledDate",
                  'total', p."total",
                  'completed', p."completed"
                )
                ORDER BY p."scheduledDate" ASC
              ) FILTER (WHERE p."scheduledDate" IS NOT NULL),
              '[]'::json
            ) AS "personalByDay"
          FROM (
            SELECT
              pt."scheduledDate",
              COUNT(*)::int AS "total",
              COUNT(*) FILTER (WHERE pt."isCompleted" = true)::int AS "completed"
            FROM "PersonalTask" pt
            WHERE pt."scheduledDate" BETWEEN ${startDate} AND ${endDate}
            GROUP BY pt."scheduledDate"
          ) p
        ),
        study_cte AS (
          SELECT
            COALESCE(
              json_agg(
                json_build_object(
                  'date', st."istDate",
                  'minutes', st."minutes"
                )
                ORDER BY st."istDate" ASC
              ) FILTER (WHERE st."istDate" IS NOT NULL),
              '[]'::json
            ) AS "studyByDay"
          FROM (
            SELECT
              ss."istDate",
              ROUND(COALESCE(SUM(ss."durationSeconds"), 0) / 60.0, 1)::float AS "minutes"
            FROM "StudySession" ss
            WHERE ss."status" = 'completed'
              AND ss."istDate" BETWEEN ${startDate} AND ${endDate}
            GROUP BY ss."istDate"
          ) st
        ),
        rest_days_cte AS (
          SELECT
            COALESCE(
              json_agg(
                json_build_object('restDate', prd."restDate", 'note', prd."note")
                ORDER BY prd."restDate" ASC
              ) FILTER (WHERE prd."restDate" IS NOT NULL),
              '[]'::json
            ) AS "restDays"
          FROM "PlannedRestDay" prd
          WHERE prd."restDate" BETWEEN ${startDate} AND ${endDate}
        ),
        freezes_cte AS (
          SELECT
            COALESCE(
              json_agg(
                json_build_object('freezeDate', sf."freezeDate", 'reason', sf."reason")
                ORDER BY sf."freezeDate" ASC
              ) FILTER (WHERE sf."freezeDate" IS NOT NULL),
              '[]'::json
            ) AS "freezes"
          FROM "StreakFreeze" sf
          WHERE sf."monthKey" = ${monthKey}
        ),
        reminders_cte AS (
          SELECT
            COALESCE(
              json_agg(
                json_build_object(
                  'id', rs."id",
                  'title', rs."title",
                  'timeOfDay', rs."timeOfDay",
                  'daysOfWeek', rs."daysOfWeek",
                  'isActive', rs."isActive"
                )
                ORDER BY rs."timeOfDay" ASC
              ) FILTER (WHERE rs."id" IS NOT NULL),
              '[]'::json
            ) AS "reminders"
          FROM "ReminderSchedule" rs
          WHERE rs."isActive" = true
        )
        SELECT
          (SELECT "scheduledByDay" FROM scheduled_cte) AS "scheduledByDay",
          (SELECT "completedByDay" FROM completed_cte) AS "completedByDay",
          (SELECT "personalByDay" FROM personal_cte) AS "personalByDay",
          (SELECT "studyByDay" FROM study_cte) AS "studyByDay",
          (SELECT "restDays" FROM rest_days_cte) AS "restDays",
          (SELECT "freezes" FROM freezes_cte) AS "freezes",
          (SELECT "reminders" FROM reminders_cte) AS "reminders"
      `;

      const row = rows[0] ?? {};
      return {
        monthKey,
        startDate,
        endDate,
        daysInMonth,
        scheduledByDay: row.scheduledByDay ?? [],
        completedByDay: row.completedByDay ?? [],
        personalByDay: row.personalByDay ?? [],
        studyByDay: row.studyByDay ?? [],
        restDays: row.restDays ?? [],
        freezes: row.freezes ?? [],
        reminders: row.reminders ?? [],
      };
    });

    res.json({ success: true, data });
  })
);

router.get(
  '/reminders',
  asyncHandler(async (_req, res) => {
    const cacheKey = `${CACHE_PREFIXES.CALENDAR}reminders`;
    const reminders = await queryCache.getOrSet(cacheKey, () =>
      prisma.reminderSchedule.findMany({
        orderBy: { timeOfDay: 'asc' },
      })
    );
    res.json({ success: true, data: reminders });
  })
);

router.post(
  '/reminders',
  validateBody(createReminderSchema),
  asyncHandler(async (req, res) => {
    const reminder = await prisma.reminderSchedule.create({
      data: req.validatedBody,
    });
    invalidateCalendarCaches();
    res.status(201).json({ success: true, data: reminder });
  })
);

router.patch(
  '/reminders/:id',
  validateParams(uuidParamsSchema),
  validateBody(updateReminderSchema),
  asyncHandler(async (req, res) => {
    const { id } = req.validatedParams;
    const existing = await prisma.reminderSchedule.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError('Reminder schedule not found.', 404, 'NOT_FOUND');
    }
    const updated = await prisma.reminderSchedule.update({
      where: { id },
      data: req.validatedBody,
    });
    invalidateCalendarCaches();
    res.json({ success: true, data: updated });
  })
);

router.delete(
  '/reminders/:id',
  validateParams(uuidParamsSchema),
  asyncHandler(async (req, res) => {
    const { id } = req.validatedParams;
    const existing = await prisma.reminderSchedule.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError('Reminder schedule not found.', 404, 'NOT_FOUND');
    }
    await prisma.reminderSchedule.delete({ where: { id } });
    invalidateCalendarCaches();
    res.json({ success: true, data: { deleted: true, id } });
  })
);

export default router;
