import { Router } from 'express';
import { z } from 'zod';
import prisma from '../config/prisma.js';
import { AppError, asyncHandler } from '../middleware/error.middleware.js';
import {
  validateBody,
  validateParams,
  validateQuery,
} from '../middleware/validate.middleware.js';
import { getISTDateString, IST_DATE_REGEX } from '../utils/istDate.util.js';
import queryCache, { CACHE_PREFIXES } from '../utils/queryCache.js';

const router = Router();

const uuidParamsSchema = z.object({
  id: z.string().uuid('Invalid study session ID'),
});

const listQuerySchema = z.object({
  istDate: z.string().regex(IST_DATE_REGEX).optional(),
  status: z.enum(['active', 'paused', 'completed']).optional(),
  mode: z.enum(['pomodoro', 'custom', 'stopwatch']).optional(),
  roadmapId: z.string().uuid().optional(),
  taskId: z.string().trim().min(1).max(120).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional().default(30),
});

const createSessionSchema = z.object({
  roadmapId: z.string().uuid().optional().nullable(),
  taskId: z.string().trim().min(1).max(120).optional().nullable(),
  taskTitle: z.string().trim().max(300).optional().nullable(),
  customTopic: z.string().trim().max(120).optional().nullable(),
  mode: z.enum(['pomodoro', 'custom', 'stopwatch']).default('pomodoro'),
  targetSeconds: z.number().int().min(60).max(28800).optional().default(1500),
});

const updateSessionSchema = z.object({
  durationSeconds: z.number().int().min(0).max(86400).optional(),
  status: z.enum(['active', 'paused', 'completed']).optional(),
  roadmapId: z.string().uuid().optional().nullable(),
  taskId: z.string().trim().min(1).max(120).optional().nullable(),
  taskTitle: z.string().trim().max(300).optional().nullable(),
  customTopic: z.string().trim().max(120).optional().nullable(),
});

const completeSessionSchema = z.object({
  sessionId: z.string().uuid().optional().nullable(),
  mode: z.enum(['pomodoro', 'custom', 'stopwatch']).optional().default('pomodoro'),
  targetSeconds: z.number().int().min(60).max(28800).optional().default(1500),
  durationSeconds: z.number().int().min(0).max(86400).optional(),
  roadmapId: z.string().uuid().optional().nullable(),
  taskId: z.string().trim().min(1).max(120).optional().nullable(),
  taskTitle: z.string().trim().max(300).optional().nullable(),
  customTopic: z.string().trim().max(120).optional().nullable(),
});

function normalizeOptionalTopic(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed.slice(0, 120) : null;
}

function invalidateFocusCaches() {
  queryCache.invalidatePrefixes([
    CACHE_PREFIXES.FOCUS,
    CACHE_PREFIXES.ANALYTICS,
    CACHE_PREFIXES.CALENDAR,
    CACHE_PREFIXES.WORKSPACE,
  ]);
}

async function startFocusSession(payload) {
  const istDate = getISTDateString();
  const customTopic = normalizeOptionalTopic(payload.customTopic);
  const useCustomTopic = Boolean(customTopic);

  const created = await prisma.$transaction(async (tx) => {
    await tx.studySession.updateMany({
      where: { status: 'active' },
      data: { status: 'paused' },
    });

    return tx.studySession.create({
      data: {
        roadmapId: useCustomTopic ? null : payload.roadmapId || null,
        taskId: useCustomTopic ? null : payload.taskId || null,
        taskTitle: useCustomTopic ? null : normalizeOptionalTopic(payload.taskTitle) || null,
        customTopic,
        mode: payload.mode,
        targetSeconds: payload.targetSeconds,
        status: 'active',
        istDate,
      },
      include: {
        roadmap: { select: { id: true, title: true } },
      },
    });
  });

  invalidateFocusCaches();
  return created;
}

router.get(
  '/sessions',
  validateQuery(listQuerySchema),
  asyncHandler(async (req, res) => {
    const q = req.validatedQuery;
    const cacheKey = `${CACHE_PREFIXES.FOCUS}sessions:${JSON.stringify(q)}`;

    const sessions = await queryCache.getOrSet(cacheKey, () => {
      const where = {};
      if (q.istDate) where.istDate = q.istDate;
      if (q.status) where.status = q.status;
      if (q.mode) where.mode = q.mode;
      if (q.roadmapId) where.roadmapId = q.roadmapId;
      if (q.taskId) where.taskId = q.taskId;

      return prisma.studySession.findMany({
        where,
        include: {
          roadmap: { select: { id: true, title: true } },
        },
        orderBy: { startedAt: 'desc' },
        take: q.limit,
      });
    });

    res.json({ success: true, data: sessions });
  })
);

router.get(
  '/today',
  asyncHandler(async (_req, res) => {
    const istDate = getISTDateString();
    const cacheKey = `${CACHE_PREFIXES.FOCUS}today:${istDate}`;
    const sessions = await queryCache.getOrSet(cacheKey, () =>
      prisma.studySession.findMany({
        where: { istDate },
        include: {
          roadmap: { select: { id: true, title: true } },
        },
        orderBy: { startedAt: 'desc' },
        take: 100,
      })
    );

    res.json({ success: true, data: sessions });
  })
);

router.get(
  '/active',
  asyncHandler(async (_req, res) => {
    const cacheKey = `${CACHE_PREFIXES.FOCUS}active`;
    const active = await queryCache.getOrSet(cacheKey, () =>
      prisma.studySession.findFirst({
        where: { status: { in: ['active', 'paused'] } },
        include: {
          roadmap: { select: { id: true, title: true } },
        },
        orderBy: { startedAt: 'desc' },
      })
    );

    res.json({ success: true, data: active });
  })
);

router.post(
  '/start',
  validateBody(createSessionSchema),
  asyncHandler(async (req, res) => {
    const created = await startFocusSession(req.validatedBody);
    res.status(201).json({ success: true, data: created });
  })
);

router.post(
  '/sessions',
  validateBody(createSessionSchema),
  asyncHandler(async (req, res) => {
    const created = await startFocusSession(req.validatedBody);
    res.status(201).json({ success: true, data: created });
  })
);

router.post(
  '/complete',
  validateBody(completeSessionSchema),
  asyncHandler(async (req, res) => {
    const body = req.validatedBody;
    const istDate = getISTDateString();

    let targetId = body.sessionId || null;
    if (!targetId) {
      const active = await prisma.studySession.findFirst({
        where: { status: { in: ['active', 'paused'] } },
        orderBy: { startedAt: 'desc' },
        select: { id: true },
      });
      targetId = active?.id || null;
    }

    const hasCustomTopicField = body.customTopic !== undefined;
    const normalizedCustomTopic = hasCustomTopicField
      ? normalizeOptionalTopic(body.customTopic)
      : undefined;

    let completedSession;
    if (targetId) {
      const existing = await prisma.studySession.findUnique({ where: { id: targetId } });
      if (!existing) {
        throw new AppError('Study session not found.', 404, 'NOT_FOUND');
      }
      const resolvedCustomTopic = hasCustomTopicField
        ? normalizedCustomTopic
        : existing.customTopic;
      const useCustomTopic = Boolean(resolvedCustomTopic);

      completedSession = await prisma.studySession.update({
        where: { id: targetId },
        data: {
          status: 'completed',
          endedAt: existing.endedAt || new Date(),
          durationSeconds:
            body.durationSeconds !== undefined
              ? body.durationSeconds
              : existing.durationSeconds || body.targetSeconds,
          roadmapId: useCustomTopic
            ? null
            : body.roadmapId !== undefined
              ? body.roadmapId
              : existing.roadmapId,
          taskId: useCustomTopic
            ? null
            : body.taskId !== undefined
              ? body.taskId
              : existing.taskId,
          taskTitle: useCustomTopic
            ? null
            : body.taskTitle !== undefined
              ? body.taskTitle
              : existing.taskTitle,
          customTopic: resolvedCustomTopic,
        },
        include: {
          roadmap: { select: { id: true, title: true } },
        },
      });
    } else {
      const useCustomTopic = Boolean(normalizedCustomTopic);

      completedSession = await prisma.studySession.create({
        data: {
          roadmapId: useCustomTopic ? null : body.roadmapId ?? null,
          taskId: useCustomTopic ? null : body.taskId ?? null,
          taskTitle: useCustomTopic ? null : body.taskTitle ?? null,
          customTopic: normalizedCustomTopic ?? null,
          mode: body.mode,
          targetSeconds: body.targetSeconds,
          durationSeconds: body.durationSeconds ?? body.targetSeconds,
          status: 'completed',
          endedAt: new Date(),
          istDate,
        },
        include: {
          roadmap: { select: { id: true, title: true } },
        },
      });
    }

    invalidateFocusCaches();
    res.json({ success: true, data: completedSession });
  })
);

router.patch(
  '/sessions/:id',
  validateParams(uuidParamsSchema),
  validateBody(updateSessionSchema),
  asyncHandler(async (req, res) => {
    const { id } = req.validatedParams;
    const existing = await prisma.studySession.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError('Study session not found.', 404, 'NOT_FOUND');
    }

    const data = { ...req.validatedBody };
    if ('customTopic' in data) {
      data.customTopic = normalizeOptionalTopic(data.customTopic);
      if (data.customTopic) {
        data.roadmapId = null;
        data.taskId = null;
        data.taskTitle = null;
      }
    }
    if (data.status === 'completed' && !existing.endedAt) {
      data.endedAt = new Date();
    }

    const updated = await prisma.studySession.update({
      where: { id },
      data,
      include: {
        roadmap: { select: { id: true, title: true } },
      },
    });

    invalidateFocusCaches();
    res.json({ success: true, data: updated });
  })
);

router.delete(
  '/sessions/:id',
  validateParams(uuidParamsSchema),
  asyncHandler(async (req, res) => {
    const { id } = req.validatedParams;
    const existing = await prisma.studySession.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError('Study session not found.', 404, 'NOT_FOUND');
    }
    await prisma.studySession.delete({ where: { id } });
    invalidateFocusCaches();
    res.json({ success: true, data: { deleted: true, id } });
  })
);

export default router;
