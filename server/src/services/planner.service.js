import prisma from '../config/prisma.js';
import { AppError } from '../middleware/error.middleware.js';
import {
  addISTDays,
  getISTDateString,
  getISTDayOfWeek,
  getISTWeekKey,
  getISTWeekRange,
  isISTWeekend,
} from '../utils/istDate.util.js';

const MAX_TASKS_PER_DAY = 6;

/**
 * Finds all incomplete RoadmapTasks with scheduledDate < istDate on active roadmaps,
 * distributes them evenly across today and upcoming Mon–Fri IST dates
 * (respecting max 6 tasks/day and skipping PlannedRestDays), updates scheduledDate,
 * and logs TaskReassignment records in a single transaction.
 */
export async function rebalanceOverdueQueue(istDate = getISTDateString()) {
  return prisma.$transaction(async (tx) => {
    const overdueTasks = await tx.roadmapTask.findMany({
      where: {
        isCompleted: false,
        scheduledDate: { lt: istDate },
        roadmap: { status: 'active' },
      },
      orderBy: [{ scheduledDate: 'asc' }, { roadmapId: 'asc' }],
      select: {
        id: true,
        title: true,
        scheduledDate: true,
        roadmapId: true,
      },
    });

    if (overdueTasks.length === 0) {
      return {
        rebalancedCount: 0,
        reassignments: [],
      };
    }

    const horizonEnd = addISTDays(istDate, 90);
    const [existingUpcoming, restDays] = await Promise.all([
      tx.roadmapTask.groupBy({
        by: ['scheduledDate'],
        where: {
          isCompleted: false,
          scheduledDate: { gte: istDate, lte: horizonEnd },
          roadmap: { status: 'active' },
        },
        _count: { id: true },
      }),
      tx.plannedRestDay.findMany({
        where: { restDate: { gte: istDate, lte: horizonEnd } },
        select: { restDate: true },
      }),
    ]);

    const loadByDate = new Map(
      existingUpcoming.map((row) => [row.scheduledDate, row._count.id])
    );
    const restSet = new Set(restDays.map((r) => r.restDate));

    // Build candidate Mon–Fri IST dates starting from istDate
    const candidateDates = [];
    let cursor = istDate;
    for (let i = 0; i < 120; i += 1) {
      if (!isISTWeekend(cursor) && !restSet.has(cursor)) {
        candidateDates.push(cursor);
      }
      cursor = addISTDays(cursor, 1);
    }

    const reassignments = [];
    const taskIdsByDate = new Map();

    for (const task of overdueTasks) {
      // Pick the eligible Mon–Fri date with the lowest current load (< MAX_TASKS_PER_DAY),
      // preferring earlier dates when balanced.
      let chosenDate = null;
      let minLoad = Infinity;

      for (const candidate of candidateDates) {
        const currentLoad = loadByDate.get(candidate) ?? 0;
        if (currentLoad < MAX_TASKS_PER_DAY && currentLoad < minLoad) {
          minLoad = currentLoad;
          chosenDate = candidate;
          if (currentLoad === 0) break;
        }
      }

      if (!chosenDate) {
        // Fallback if 120 weekdays are somehow all full
        chosenDate = candidateDates[candidateDates.length - 1] ?? istDate;
      }

      loadByDate.set(chosenDate, (loadByDate.get(chosenDate) ?? 0) + 1);

      if (!taskIdsByDate.has(chosenDate)) {
        taskIdsByDate.set(chosenDate, []);
      }
      taskIdsByDate.get(chosenDate).push(task.id);

      reassignments.push({
        taskId: task.id,
        fromDate: task.scheduledDate,
        toDate: chosenDate,
        reason: 'Overdue queue rebalance (max 6 tasks/day Mon-Fri IST)',
      });
    }

    for (const [targetDate, taskIds] of taskIdsByDate.entries()) {
      await tx.roadmapTask.updateMany({
        where: { id: { in: taskIds } },
        data: { scheduledDate: targetDate },
      });
    }
    await tx.taskReassignment.createMany({ data: reassignments });

    return {
      rebalancedCount: reassignments.length,
      reassignments,
    };
  });
}

/**
 * Weekend Review Mode:
 * - Saturday (dayOfWeek === 6): returns Mon–Fri completed tasks, notes created/updated
 *   this week, and difficult assessments/topics from the week.
 * - Sunday (dayOfWeek === 7): returns TopicAssessment records for getISTWeekKey(istDate).
 * - Weekday: returns current week summary with mode: 'weekday'.
 */
export async function getWeekendReviewData(istDate = getISTDateString()) {
  const dayOfWeek = getISTDayOfWeek(istDate);
  const weekKey = getISTWeekKey(istDate);
  const { monday, friday, sunday } = getISTWeekRange(istDate);

  // Convert IST week bounds to UTC timestamps for DateTime columns
  // Monday 00:00 IST = Sunday 18:30 UTC (minus 330 mins)
  const weekStartUTC = new Date(`${monday}T00:00:00.000+05:30`);
  const weekEndUTC = new Date(`${sunday}T23:59:59.999+05:30`);

  if (dayOfWeek === 6) {
    // Saturday review: at most 2 concurrent queries
    const [saturdayRows, difficultAssessments] = await Promise.all([
      prisma.$queryRaw`
        WITH completed_tasks_cte AS (
          SELECT
            COALESCE(
              json_agg(
                json_build_object(
                  'id', t."id",
                  'title', t."title",
                  'taskType', t."taskType",
                  'scheduledDate', t."scheduledDate",
                  'completedAt', t."completedAt",
                  'roadmapTitle', r."title",
                  'dayNumber', d."dayNumber"
                )
                ORDER BY t."completedAt" DESC
              ) FILTER (WHERE t."id" IS NOT NULL),
              '[]'::json
            ) AS "completedTasks"
          FROM "RoadmapTask" t
          JOIN "Roadmap" r ON r."id" = t."roadmapId"
          JOIN "RoadmapDay" d ON d."id" = t."roadmapDayId"
          WHERE t."isCompleted" = true
            AND t."completedAt" IS NOT NULL
            AND TO_CHAR(t."completedAt" + INTERVAL '330 minutes', 'YYYY-MM-DD') BETWEEN ${monday} AND ${friday}
        ),
        week_notes_cte AS (
          SELECT
            COALESCE(
              json_agg(
                json_build_object(
                  'id', n."id",
                  'title', n."title",
                  'templateType', n."templateType",
                  'updatedAt', n."updatedAt",
                  'createdAt', n."createdAt"
                )
                ORDER BY n."updatedAt" DESC
              ) FILTER (WHERE n."id" IS NOT NULL),
              '[]'::json
            ) AS "notes"
          FROM "Note" n
          WHERE n."isArchived" = false
            AND (
              (n."createdAt" BETWEEN ${weekStartUTC} AND ${weekEndUTC})
              OR (n."updatedAt" BETWEEN ${weekStartUTC} AND ${weekEndUTC})
            )
        ),
        difficult_revisions_cte AS (
          SELECT
            COALESCE(
              json_agg(
                json_build_object(
                  'id', rs."id",
                  'topicTitle', rs."topicTitle",
                  'sourceType', rs."sourceType",
                  'lastRating', rs."lastRating",
                  'nextReviewDate', rs."nextReviewDate"
                )
                ORDER BY rs."updatedAt" DESC
              ) FILTER (WHERE rs."id" IS NOT NULL),
              '[]'::json
            ) AS "difficultRevisions"
          FROM "RevisionSchedule" rs
          WHERE rs."lastRating" IN ('again', 'hard')
        )
        SELECT
          (SELECT "completedTasks" FROM completed_tasks_cte) AS "completedTasks",
          (SELECT "notes" FROM week_notes_cte) AS "notes",
          (SELECT "difficultRevisions" FROM difficult_revisions_cte) AS "difficultRevisions"
      `,
      prisma.topicAssessment.findMany({
        where: { weekKey, rating: 'difficult' },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    const row = saturdayRows[0] ?? {};
    return {
      istDate,
      dayOfWeek,
      mode: 'saturday_review',
      weekKey,
      weekRange: { monday, friday, sunday },
      completedTasks: row.completedTasks ?? [],
      notes: row.notes ?? [],
      difficultTasks: difficultAssessments,
      difficultRevisions: row.difficultRevisions ?? [],
    };
  }

  if (dayOfWeek === 7) {
    const assessments = await prisma.topicAssessment.findMany({
      where: { weekKey },
      orderBy: { createdAt: 'desc' },
    });

    return {
      istDate,
      dayOfWeek,
      mode: 'sunday_assessment',
      weekKey,
      weekRange: { monday, friday, sunday },
      assessments,
    };
  }

  const assessments = await prisma.topicAssessment.findMany({
    where: { weekKey },
    orderBy: { createdAt: 'desc' },
  });

  return {
    istDate,
    dayOfWeek,
    mode: 'weekday',
    weekKey,
    weekRange: { monday, friday, sunday },
    assessments,
  };
}

export async function getPlannerForDate(istDate = getISTDateString()) {
  const [rawRoadmapTasks, personalTasks] = await Promise.all([
    prisma.roadmapTask.findMany({
      where: {
        scheduledDate: istDate,
        roadmap: { status: 'active' },
      },
      include: {
        roadmap: { select: { id: true, title: true } },
        roadmapDay: {
          select: {
            id: true,
            dayNumber: true,
            title: true,
            completedDate: true,
            postponedToDate: true,
          },
        },
      },
      orderBy: [{ isCompleted: 'asc' }, { estimatedMinutes: 'desc' }, { title: 'asc' }],
    }),
    prisma.personalTask.findMany({
      where: { scheduledDate: istDate },
      orderBy: [{ isCompleted: 'asc' }, { title: 'asc' }],
    }),
  ]);

  const roadmapTasks = rawRoadmapTasks.map((t) => ({
    ...t,
    isCarriedForward:
      !t.isCompleted && (t.scheduledDate < istDate || (t.carryForwardCount || 0) > 0),
  }));

  const [overdueCount, rawOverdueTasks] = await Promise.all([
    prisma.roadmapTask.count({
      where: {
        isCompleted: false,
        scheduledDate: { lt: istDate },
        roadmap: { status: 'active' },
      },
    }),
    prisma.roadmapTask.findMany({
      where: {
        isCompleted: false,
        scheduledDate: { lt: istDate },
        roadmap: { status: 'active' },
      },
      include: {
        roadmap: { select: { id: true, title: true } },
        roadmapDay: {
          select: {
            id: true,
            dayNumber: true,
            title: true,
          },
        },
      },
      orderBy: [
        { scheduledDate: 'asc' },
        { roadmapDay: { dayNumber: 'asc' } },
        { title: 'asc' },
      ],
      take: 30,
    }),
  ]);

  const overdueTasks = rawOverdueTasks.map((t) => ({
    ...t,
    isCarriedForward: true,
  }));

  return {
    istDate,
    roadmapTasks,
    personalTasks,
    overdueCount,
    overdueTasks,
  };
}

export async function getPlannerRange(startDate, endDate) {
  const [roadmapTasks, personalTasks] = await Promise.all([
    prisma.roadmapTask.findMany({
      where: {
        scheduledDate: { gte: startDate, lte: endDate },
        roadmap: { status: 'active' },
      },
      include: {
        roadmap: { select: { id: true, title: true } },
        roadmapDay: { select: { id: true, dayNumber: true, title: true } },
      },
      orderBy: [{ scheduledDate: 'asc' }, { isCompleted: 'asc' }],
    }),
    prisma.personalTask.findMany({
      where: { scheduledDate: { gte: startDate, lte: endDate } },
      orderBy: [{ scheduledDate: 'asc' }, { isCompleted: 'asc' }],
    }),
  ]);

  return { startDate, endDate, roadmapTasks, personalTasks };
}

export async function createPersonalTask(data) {
  return prisma.personalTask.create({ data });
}

export async function updatePersonalTask(id, data) {
  const existing = await prisma.personalTask.findUnique({ where: { id } });
  if (!existing) {
    throw new AppError('Personal task not found.', 404, 'NOT_FOUND');
  }

  const updateData = { ...data };
  if (typeof data.isCompleted === 'boolean') {
    updateData.completedAt = data.isCompleted ? new Date() : null;
  }

  return prisma.personalTask.update({
    where: { id },
    data: updateData,
  });
}

export async function deletePersonalTask(id) {
  const existing = await prisma.personalTask.findUnique({ where: { id } });
  if (!existing) {
    throw new AppError('Personal task not found.', 404, 'NOT_FOUND');
  }
  await prisma.personalTask.delete({ where: { id } });
  return { deleted: true, id };
}

export async function createRestDay({ restDate, note }) {
  return prisma.plannedRestDay.upsert({
    where: { restDate },
    update: { note: note ?? null },
    create: { restDate, note: note ?? null },
  });
}

export async function deleteRestDay(restDate) {
  const existing = await prisma.plannedRestDay.findUnique({ where: { restDate } });
  if (!existing) {
    throw new AppError('Planned rest day not found.', 404, 'NOT_FOUND');
  }
  await prisma.plannedRestDay.delete({ where: { restDate } });
  return { deleted: true, restDate };
}

export async function createTopicAssessment(data) {
  const weekKey = data.weekKey || getISTWeekKey(getISTDateString());
  return prisma.topicAssessment.create({
    data: {
      weekKey,
      topic: data.topic,
      rating: data.rating,
      mistakes: data.mistakes ?? null,
      weakAreas: data.weakAreas ?? null,
      nextWeekGoal: data.nextWeekGoal ?? null,
    },
  });
}

export default {
  rebalanceOverdueQueue,
  getWeekendReviewData,
  getPlannerForDate,
  getPlannerRange,
  createPersonalTask,
  updatePersonalTask,
  deletePersonalTask,
  createRestDay,
  deleteRestDay,
  createTopicAssessment,
};
