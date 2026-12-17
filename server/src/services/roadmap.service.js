import prisma from '../config/prisma.js';
import { AppError } from '../middleware/error.middleware.js';
import { addISTDays, getISTDateString, isISTWeekend } from '../utils/istDate.util.js';
import queryCache, {
  CACHE_PREFIXES,
  invalidateWorkspaceRelated,
} from '../utils/queryCache.js';
import { evaluateAndApplyFreezes } from './streak.service.js';

function invalidateRoadmapAndWorkspaceCaches() {
  queryCache.invalidatePrefix(CACHE_PREFIXES.ROADMAPS);
  invalidateWorkspaceRelated();
}

function slugify(input) {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Computes Mon–Fri IST scheduled dates for dayNumber (1-based) starting from startDate.
 */
function computeScheduledDateForDay(startDate, dayNumber) {
  let current = startDate;
  while (isISTWeekend(current)) {
    current = addISTDays(current, 1);
  }
  let remaining = Math.max(0, dayNumber - 1);
  while (remaining > 0) {
    current = addISTDays(current, 1);
    if (!isISTWeekend(current)) {
      remaining -= 1;
    }
  }
  return current;
}

export async function listRoadmaps({ status, categorySlug } = {}) {
  const where = {};
  if (status) where.status = status;
  if (categorySlug) where.category = { slug: categorySlug };

  const roadmaps = await prisma.roadmap.findMany({
    where,
    include: {
      category: true,
      _count: {
        select: { modules: true, days: true, tasks: true },
      },
      days: {
        select: { isCompleted: true },
      },
    },
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
  });

  return roadmaps.map((rm) => {
    const totalDays = rm.days.length;
    const completedDays = rm.days.filter((d) => d.isCompleted).length;
    const progressPercent =
      totalDays > 0 ? Number(((completedDays / totalDays) * 100).toFixed(1)) : 0;
    const { days: _days, ...rest } = rm;
    return {
      ...rest,
      totalDays,
      completedDays,
      progressPercent,
    };
  });
}

export async function getRoadmapById(id) {
  const roadmap = await prisma.roadmap.findUnique({
    where: { id },
    include: {
      category: true,
      pauseHistory: { orderBy: { createdAt: 'desc' }, take: 10 },
      modules: {
        orderBy: { sortOrder: 'asc' },
        include: {
          days: {
            orderBy: { dayNumber: 'asc' },
            include: {
              tasks: {
                orderBy: [
                  { isCompleted: 'asc' },
                  { estimatedMinutes: 'desc' },
                  { title: 'asc' },
                ],
              },
            },
          },
        },
      },
    },
  });

  if (!roadmap) {
    throw new AppError('Roadmap not found.', 404, 'NOT_FOUND');
  }

  let totalDays = 0;
  let completedDays = 0;
  for (const mod of roadmap.modules) {
    for (const day of mod.days) {
      totalDays += 1;
      if (day.isCompleted) completedDays += 1;
    }
  }

  return {
    ...roadmap,
    totalDays,
    completedDays,
    progressPercent:
      totalDays > 0 ? Number(((completedDays / totalDays) * 100).toFixed(1)) : 0,
  };
}

/**
 * Bulk-imports a syllabus into Category -> Roadmap -> Modules -> RoadmapDays -> RoadmapTasks
 * inside a single Prisma transaction.
 */
export async function importSyllabus(payload) {
  const startDate = payload.startDate || getISTDateString();
  const categorySlug = slugify(payload.categoryName);

  return prisma.$transaction(async (tx) => {
    let category = await tx.category.findFirst({
      where: {
        OR: [{ name: payload.categoryName }, { slug: categorySlug }],
      },
    });

    if (!category) {
      const maxSort = await tx.category.aggregate({ _max: { sortOrder: true } });
      category = await tx.category.create({
        data: {
          name: payload.categoryName,
          slug: categorySlug,
          sortOrder: (maxSort._max.sortOrder ?? -1) + 1,
        },
      });
    }

    const maxRoadmapSort = await tx.roadmap.aggregate({ _max: { sortOrder: true } });

    const roadmap = await tx.roadmap.create({
      data: {
        categoryId: category.id,
        title: payload.title,
        description: payload.description ?? null,
        durationDays: payload.durationDays,
        dailyTargetMinutes: payload.dailyTargetMinutes,
        status: payload.status ?? 'active',
        startDate,
        sortOrder: (maxRoadmapSort._max.sortOrder ?? -1) + 1,
      },
    });

    const tasksToInsert = [];

    for (let modIdx = 0; modIdx < payload.modules.length; modIdx += 1) {
      const modInput = payload.modules[modIdx];
      const mod = await tx.module.create({
        data: {
          roadmapId: roadmap.id,
          title: modInput.title,
          sortOrder: modIdx + 1,
        },
      });

      for (const dayInput of modInput.days) {
        const day = await tx.roadmapDay.create({
          data: {
            roadmapId: roadmap.id,
            moduleId: mod.id,
            dayNumber: dayInput.dayNumber,
            title: dayInput.title,
            estimatedMinutes: dayInput.estimatedMinutes ?? 45,
          },
        });

        const scheduledDate = computeScheduledDateForDay(startDate, dayInput.dayNumber);

        for (const taskInput of dayInput.tasks) {
          tasksToInsert.push({
            roadmapId: roadmap.id,
            roadmapDayId: day.id,
            title: taskInput.title,
            description: taskInput.description ?? null,
            taskType: taskInput.taskType ?? 'study',
            estimatedMinutes: taskInput.estimatedMinutes ?? 20,
            scheduledDate,
          });
        }
      }
    }

    if (tasksToInsert.length > 0) {
      await tx.roadmapTask.createMany({ data: tasksToInsert });
    }

    return {
      roadmap,
      category,
      modulesCount: payload.modules.length,
      tasksCount: tasksToInsert.length,
    };
  });
}

export async function updateRoadmap(id, data) {
  const existing = await prisma.roadmap.findUnique({ where: { id } });
  if (!existing) {
    throw new AppError('Roadmap not found.', 404, 'NOT_FOUND');
  }
  return prisma.roadmap.update({
    where: { id },
    data,
  });
}

export async function updateRoadmapStatus(id, { status, reason }) {
  const existing = await prisma.roadmap.findUnique({ where: { id } });
  if (!existing) {
    throw new AppError('Roadmap not found.', 404, 'NOT_FOUND');
  }

  return prisma.$transaction(async (tx) => {
    const updated = await tx.roadmap.update({
      where: { id },
      data: {
        status,
        pausedAt: status === 'paused' ? new Date() : status === 'active' ? null : existing.pausedAt,
      },
    });

    if (status === 'paused' || (status === 'active' && existing.status === 'paused')) {
      await tx.roadmapPauseHistory.create({
        data: {
          roadmapId: id,
          action: status === 'paused' ? 'paused' : 'resumed',
          reason: reason ?? null,
        },
      });
    }

    return updated;
  });
}

export async function toggleTaskCompletion(taskId, explicitCompleted) {
  const currentISTDate = getISTDateString();

  const result = await prisma.$transaction(async (tx) => {
    const task = await tx.roadmapTask.findUnique({
      where: { id: taskId },
      select: { id: true, roadmapDayId: true, isCompleted: true },
    });

    if (!task) {
      throw new AppError('Roadmap task not found.', 404, 'NOT_FOUND');
    }

    // Lock parent RoadmapDay row so concurrent task toggles on the same day serialize cleanly
    await tx.$queryRaw`
      SELECT "id" FROM "RoadmapDay" WHERE "id" = ${task.roadmapDayId} FOR UPDATE
    `;

    const nextCompleted =
      typeof explicitCompleted === 'boolean' ? explicitCompleted : !task.isCompleted;
    const now = new Date();

    const updatedTask = await tx.roadmapTask.update({
      where: { id: taskId },
      data: {
        isCompleted: nextCompleted,
        completedAt: nextCompleted ? now : null,
      },
    });

    const remainingCount = await tx.roadmapTask.count({
      where: {
        roadmapDayId: updatedTask.roadmapDayId,
        isCompleted: false,
      },
    });

    const updatedDay =
      remainingCount === 0
        ? await tx.roadmapDay.update({
            where: { id: updatedTask.roadmapDayId },
            data: {
              isCompleted: true,
              completedAt: now,
              completedDate: currentISTDate,
            },
          })
        : await tx.roadmapDay.update({
            where: { id: updatedTask.roadmapDayId },
            data: {
              isCompleted: false,
              completedAt: null,
              completedDate: null,
            },
          });

    return { task: updatedTask, day: updatedDay };
  });

  // Evaluate and apply monthly freezes ONLY on mutations
  await evaluateAndApplyFreezes(currentISTDate);
  invalidateRoadmapAndWorkspaceCaches();

  return result;
}

export async function toggleDayCompletion(dayId, explicitCompleted) {
  const istDate = getISTDateString();

  const result = await prisma.$transaction(async (tx) => {
    const day = await tx.roadmapDay.findUnique({
      where: { id: dayId },
      select: { id: true, isCompleted: true },
    });

    if (!day) {
      throw new AppError('Roadmap day not found.', 404, 'NOT_FOUND');
    }

    const nextCompleted =
      typeof explicitCompleted === 'boolean' ? explicitCompleted : !day.isCompleted;
    const now = new Date();

    const updatedDay = await tx.roadmapDay.update({
      where: { id: dayId },
      data: {
        isCompleted: nextCompleted,
        completedAt: nextCompleted ? now : null,
        completedDate: nextCompleted ? istDate : null,
      },
    });

    await tx.roadmapTask.updateMany({
      where: { roadmapDayId: dayId },
      data: {
        isCompleted: nextCompleted,
        completedAt: nextCompleted ? now : null,
      },
    });

    return updatedDay;
  });

  await evaluateAndApplyFreezes(istDate);
  invalidateRoadmapAndWorkspaceCaches();

  return result;
}

async function resolveNextISTLearningDate(tx, istDate) {
  const horizonEnd = addISTDays(istDate, 21);
  const restDays = await tx.plannedRestDay.findMany({
    where: { restDate: { gt: istDate, lte: horizonEnd } },
    select: { restDate: true },
  });
  const restSet = new Set(restDays.map((r) => r.restDate));

  let candidate = addISTDays(istDate, 1);
  for (let i = 0; i < 21; i += 1) {
    if (!isISTWeekend(candidate) && !restSet.has(candidate)) {
      return candidate;
    }
    candidate = addISTDays(candidate, 1);
  }
  return addISTDays(istDate, 1);
}

export async function postponeTask(taskId, { reason } = {}) {
  const istDate = getISTDateString();

  return prisma.$transaction(async (tx) => {
    const task = await tx.roadmapTask.findUnique({
      where: { id: taskId },
      select: {
        id: true,
        roadmapDayId: true,
        isCompleted: true,
        scheduledDate: true,
      },
    });

    if (!task) {
      throw new AppError('Roadmap task not found.', 404, 'NOT_FOUND');
    }

    if (task.isCompleted) {
      throw new AppError('Completed tasks cannot be postponed.', 400, 'BAD_REQUEST');
    }

    const nextDate = await resolveNextISTLearningDate(tx, istDate);

    const [updatedTask, updatedDay] = await Promise.all([
      tx.roadmapTask.update({
        where: { id: taskId },
        data: {
          scheduledDate: nextDate,
          carryForwardCount: { increment: 1 },
        },
      }),
      tx.roadmapDay.update({
        where: { id: task.roadmapDayId },
        data: { postponedToDate: nextDate },
      }),
    ]);

    await tx.taskReassignment.create({
      data: {
        taskId,
        fromDate: task.scheduledDate,
        toDate: nextDate,
        reason: reason || 'Explicitly postponed to next IST learning day',
      },
    });

    return {
      task: updatedTask,
      day: updatedDay,
      postponedToDate: nextDate,
    };
  });
}

export async function postponeDay(dayId, { reason } = {}) {
  const istDate = getISTDateString();

  return prisma.$transaction(async (tx) => {
    const day = await tx.roadmapDay.findUnique({
      where: { id: dayId },
      include: {
        tasks: {
          where: { isCompleted: false },
          select: { id: true, scheduledDate: true },
        },
      },
    });

    if (!day) {
      throw new AppError('Roadmap day not found.', 404, 'NOT_FOUND');
    }

    if (day.tasks.length === 0) {
      throw new AppError('No incomplete tasks left in this day to postpone.', 400, 'BAD_REQUEST');
    }

    const nextDate = await resolveNextISTLearningDate(tx, istDate);

    const updatedDay = await tx.roadmapDay.update({
      where: { id: dayId },
      data: { postponedToDate: nextDate },
    });

    await tx.roadmapTask.updateMany({
      where: {
        roadmapDayId: dayId,
        isCompleted: false,
      },
      data: {
        scheduledDate: nextDate,
        carryForwardCount: { increment: 1 },
      },
    });

    await tx.taskReassignment.createMany({
      data: day.tasks.map((t) => ({
        taskId: t.id,
        fromDate: t.scheduledDate,
        toDate: nextDate,
        reason: reason || 'Day explicitly postponed to next IST learning day',
      })),
    });

    return {
      day: updatedDay,
      postponedTasksCount: day.tasks.length,
      postponedToDate: nextDate,
    };
  });
}

export async function deleteRoadmap(id) {
  const existing = await prisma.roadmap.findUnique({ where: { id } });
  if (!existing) {
    throw new AppError('Roadmap not found.', 404, 'NOT_FOUND');
  }
  await prisma.roadmap.delete({ where: { id } });
  return { deleted: true, id };
}

export async function listCategories() {
  return prisma.category.findMany({
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
  });
}

export async function createRoadmap(payload) {
  const startDate = payload.startDate || getISTDateString();
  const categorySlug = slugify(payload.categoryName);

  return prisma.$transaction(async (tx) => {
    let category = await tx.category.findFirst({
      where: {
        OR: [{ name: payload.categoryName }, { slug: categorySlug }],
      },
    });

    if (!category) {
      const maxSort = await tx.category.aggregate({ _max: { sortOrder: true } });
      category = await tx.category.create({
        data: {
          name: payload.categoryName,
          slug: categorySlug,
          sortOrder: (maxSort._max.sortOrder ?? -1) + 1,
        },
      });
    }

    const maxRoadmapSort = await tx.roadmap.aggregate({ _max: { sortOrder: true } });

    const roadmap = await tx.roadmap.create({
      data: {
        categoryId: category.id,
        title: payload.title,
        description: payload.description ?? null,
        durationDays: payload.durationDays ?? 30,
        dailyTargetMinutes: payload.dailyTargetMinutes ?? 60,
        status: payload.status ?? 'active',
        startDate,
        sortOrder: (maxRoadmapSort._max.sortOrder ?? -1) + 1,
      },
    });

    // Automatically create the initial Module and Day 1 when starting from scratch
    const initialModule = await tx.module.create({
      data: {
        roadmapId: roadmap.id,
        title: payload.initialModuleTitle?.trim() || 'Module 1: Foundations',
        sortOrder: 1,
      },
    });

    await tx.roadmapDay.create({
      data: {
        roadmapId: roadmap.id,
        moduleId: initialModule.id,
        dayNumber: 1,
        title: payload.initialDayTitle?.trim() || 'Day 1: Kickoff & Setup',
        estimatedMinutes: payload.dailyTargetMinutes ?? 60,
      },
    });

    return tx.roadmap.findUnique({
      where: { id: roadmap.id },
      include: {
        category: true,
        modules: { include: { days: true } },
      },
    });
  });
}

export async function addModuleToRoadmap(roadmapId, { title }) {
  return prisma.$transaction(async (tx) => {
    const roadmap = await tx.roadmap.findUnique({ where: { id: roadmapId } });
    if (!roadmap) {
      throw new AppError('Roadmap not found.', 404, 'NOT_FOUND');
    }

    const maxSort = await tx.module.aggregate({
      where: { roadmapId },
      _max: { sortOrder: true },
    });

    return tx.module.create({
      data: {
        roadmapId,
        title,
        sortOrder: (maxSort._max.sortOrder ?? 0) + 1,
      },
      include: { days: true },
    });
  });
}

export async function addDayToRoadmap(roadmapId, { moduleId, dayNumber, title, estimatedMinutes = 45, scheduledDate }) {
  const istDate = scheduledDate || getISTDateString();
  return prisma.$transaction(async (tx) => {
    const roadmap = await tx.roadmap.findUnique({
      where: { id: roadmapId },
      include: {
        modules: { orderBy: { sortOrder: 'asc' } },
        days: { orderBy: { dayNumber: 'desc' }, take: 1 },
      },
    });
    if (!roadmap) {
      throw new AppError('Roadmap not found.', 404, 'NOT_FOUND');
    }

    let targetModuleId = moduleId;
    if (!targetModuleId) {
      if (roadmap.modules.length > 0) {
        targetModuleId = roadmap.modules[roadmap.modules.length - 1].id;
      } else {
        const createdMod = await tx.module.create({
          data: { roadmapId, title: 'Module 1', sortOrder: 1 },
        });
        targetModuleId = createdMod.id;
      }
    }

    const nextDayNumber = dayNumber ?? (roadmap.days[0]?.dayNumber ?? 0) + 1;

    const day = await tx.roadmapDay.create({
      data: {
        roadmapId,
        moduleId: targetModuleId,
        dayNumber: nextDayNumber,
        title,
        estimatedMinutes,
      },
    });

    return tx.roadmapDay.findUnique({
      where: { id: day.id },
      include: { tasks: true },
    });
  });
}

export async function addTaskToDay(
  dayId,
  { title, description = null, taskType = 'study', estimatedMinutes = 20, scheduledDate }
) {
  const day = await prisma.roadmapDay.findUnique({
    where: { id: dayId },
    include: { roadmap: { select: { startDate: true } } },
  });
  if (!day) {
    throw new AppError('Roadmap day not found.', 404, 'NOT_FOUND');
  }

  const targetDate =
    scheduledDate ||
    computeScheduledDateForDay(day.roadmap.startDate || getISTDateString(), day.dayNumber);

  return prisma.$transaction(async (tx) => {
    const task = await tx.roadmapTask.create({
      data: {
        roadmapId: day.roadmapId,
        roadmapDayId: day.id,
        title,
        description,
        taskType,
        estimatedMinutes,
        scheduledDate: targetDate,
      },
    });

    if (day.isCompleted) {
      await tx.roadmapDay.update({
        where: { id: day.id },
        data: { isCompleted: false, completedAt: null, completedDate: null },
      });
    }

    return task;
  });
}

export default {
  listCategories,
  listRoadmaps,
  getRoadmapById,
  createRoadmap,
  importSyllabus,
  updateRoadmap,
  updateRoadmapStatus,
  toggleTaskCompletion,
  toggleDayCompletion,
  postponeTask,
  postponeDay,
  deleteRoadmap,
  addModuleToRoadmap,
  addDayToRoadmap,
  addTaskToDay,
};
