import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../middleware/error.middleware.js';
import {
  validateBody,
  validateParams,
  validateQuery,
} from '../middleware/validate.middleware.js';
import roadmapService from '../services/roadmap.service.js';
import { IST_DATE_REGEX } from '../utils/istDate.util.js';
import queryCache, {
  CACHE_PREFIXES,
  invalidateWorkspaceRelated,
} from '../utils/queryCache.js';

const router = Router();

const uuidParamsSchema = z.object({
  id: z.string().uuid('Invalid roadmap ID'),
});

const taskIdParamsSchema = z.object({
  taskId: z.string().uuid('Invalid task ID'),
});

const dayIdParamsSchema = z.object({
  dayId: z.string().uuid('Invalid day ID'),
});

const listQuerySchema = z.object({
  status: z.enum(['active', 'paused', 'archived']).optional(),
  categorySlug: z.string().min(1).optional(),
});

const TASK_TYPE_ENUM = z.enum([
  'study',
  'code',
  'practice',
  'learn',
  'project',
  'vocab',
]);

const importSyllabusSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).optional().nullable(),
  categoryName: z.string().trim().min(1).max(120),
  durationDays: z.number().int().min(1).max(1000),
  dailyTargetMinutes: z.number().int().min(5).max(720),
  startDate: z.string().regex(IST_DATE_REGEX).optional(),
  status: z.enum(['active', 'paused', 'archived']).optional(),
  modules: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(200),
        days: z
          .array(
            z.object({
              dayNumber: z.number().int().min(1),
              title: z.string().trim().min(1).max(200),
              estimatedMinutes: z.number().int().min(1).max(720).optional(),
              tasks: z
                .array(
                  z.object({
                    title: z.string().trim().min(1).max(300),
                    description: z.string().trim().max(2000).optional().nullable(),
                    taskType: TASK_TYPE_ENUM.optional(),
                    estimatedMinutes: z.number().int().min(1).max(720).optional(),
                  })
                )
                .min(1),
            })
          )
          .min(1),
      })
    )
    .min(1),
});

const updateRoadmapSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(2000).optional().nullable(),
  dailyTargetMinutes: z.number().int().min(5).max(720).optional(),
  sortOrder: z.number().int().min(0).optional(),
});

const updateStatusSchema = z.object({
  status: z.enum(['active', 'paused', 'archived']),
  reason: z.string().trim().max(500).optional().nullable(),
});

const toggleBodySchema = z
  .object({
    isCompleted: z.boolean().optional(),
  })
  .optional()
  .default({});

const postponeBodySchema = z
  .object({
    reason: z.string().trim().max(500).optional(),
  })
  .optional()
  .default({});

const createRoadmapSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).optional().nullable(),
  categoryName: z.string().trim().min(1).max(120),
  durationDays: z.number().int().min(1).max(1000).optional().default(30),
  dailyTargetMinutes: z.number().int().min(5).max(720).optional().default(60),
  startDate: z.string().regex(IST_DATE_REGEX).optional(),
  status: z.enum(['active', 'paused', 'archived']).optional(),
  initialModuleTitle: z.string().trim().max(200).optional(),
  initialDayTitle: z.string().trim().max(200).optional(),
});

const createModuleSchema = z.object({
  title: z.string().trim().min(1).max(200),
});

const createDaySchema = z.object({
  moduleId: z.string().uuid().optional(),
  dayNumber: z.number().int().min(1).optional(),
  title: z.string().trim().min(1).max(200),
  estimatedMinutes: z.number().int().min(5).max(720).optional().default(45),
  scheduledDate: z.string().regex(IST_DATE_REGEX).optional(),
});

const createTaskSchema = z.object({
  title: z.string().trim().min(1).max(300),
  description: z.string().trim().max(2000).optional().nullable(),
  taskType: TASK_TYPE_ENUM.optional().default('study'),
  estimatedMinutes: z.number().int().min(1).max(480).optional().default(20),
  scheduledDate: z.string().regex(IST_DATE_REGEX).optional(),
});

function invalidateRoadmapCaches() {
  queryCache.invalidatePrefix(CACHE_PREFIXES.ROADMAPS);
  invalidateWorkspaceRelated();
}

router.get(
  '/categories',
  asyncHandler(async (_req, res) => {
    const cacheKey = `${CACHE_PREFIXES.ROADMAPS}categories`;
    const categories = await queryCache.getOrSet(cacheKey, () =>
      roadmapService.listCategories()
    );
    res.json({ success: true, data: categories });
  })
);

router.get(
  '/',
  validateQuery(listQuerySchema),
  asyncHandler(async (req, res) => {
    const { status, categorySlug } = req.validatedQuery;
    const cacheKey = `${CACHE_PREFIXES.ROADMAPS}list:${status || 'all'}:${categorySlug || 'all'}`;

    const roadmaps = await queryCache.getOrSet(cacheKey, () =>
      roadmapService.listRoadmaps({ status, categorySlug })
    );

    res.json({ success: true, data: roadmaps });
  })
);

router.post(
  '/',
  validateBody(createRoadmapSchema),
  asyncHandler(async (req, res) => {
    const created = await roadmapService.createRoadmap(req.validatedBody);
    invalidateRoadmapCaches();
    res.status(201).json({ success: true, data: created });
  })
);

router.get(
  '/:id',
  validateParams(uuidParamsSchema),
  asyncHandler(async (req, res) => {
    const { id } = req.validatedParams;
    const cacheKey = `${CACHE_PREFIXES.ROADMAPS}detail:${id}`;

    const roadmap = await queryCache.getOrSet(cacheKey, () =>
      roadmapService.getRoadmapById(id)
    );

    res.json({ success: true, data: roadmap });
  })
);

router.post(
  '/import-syllabus',
  validateBody(importSyllabusSchema),
  asyncHandler(async (req, res) => {
    const result = await roadmapService.importSyllabus(req.validatedBody);
    invalidateRoadmapCaches();
    res.status(201).json({ success: true, data: result });
  })
);

router.patch(
  '/:id',
  validateParams(uuidParamsSchema),
  validateBody(updateRoadmapSchema),
  asyncHandler(async (req, res) => {
    const updated = await roadmapService.updateRoadmap(
      req.validatedParams.id,
      req.validatedBody
    );
    invalidateRoadmapCaches();
    res.json({ success: true, data: updated });
  })
);

router.patch(
  '/:id/status',
  validateParams(uuidParamsSchema),
  validateBody(updateStatusSchema),
  asyncHandler(async (req, res) => {
    const updated = await roadmapService.updateRoadmapStatus(
      req.validatedParams.id,
      req.validatedBody
    );
    invalidateRoadmapCaches();
    res.json({ success: true, data: updated });
  })
);

async function handleToggleTask(req, res) {
  const result = await roadmapService.toggleTaskCompletion(
    req.validatedParams.taskId,
    req.validatedBody?.isCompleted
  );
  invalidateRoadmapCaches();
  res.json({ success: true, data: result });
}

router.patch(
  '/tasks/:taskId/toggle',
  validateParams(taskIdParamsSchema),
  validateBody(toggleBodySchema),
  asyncHandler(handleToggleTask)
);

router.post(
  '/tasks/:taskId/toggle',
  validateParams(taskIdParamsSchema),
  validateBody(toggleBodySchema),
  asyncHandler(handleToggleTask)
);

router.post(
  '/tasks/:taskId/postpone',
  validateParams(taskIdParamsSchema),
  validateBody(postponeBodySchema),
  asyncHandler(async (req, res) => {
    const result = await roadmapService.postponeTask(
      req.validatedParams.taskId,
      req.validatedBody
    );
    invalidateRoadmapCaches();
    res.json({ success: true, data: result });
  })
);

router.patch(
  '/days/:dayId/toggle',
  validateParams(dayIdParamsSchema),
  validateBody(toggleBodySchema),
  asyncHandler(async (req, res) => {
    const result = await roadmapService.toggleDayCompletion(
      req.validatedParams.dayId,
      req.validatedBody?.isCompleted
    );
    invalidateRoadmapCaches();
    res.json({ success: true, data: result });
  })
);

router.post(
  '/days/:dayId/postpone',
  validateParams(dayIdParamsSchema),
  validateBody(postponeBodySchema),
  asyncHandler(async (req, res) => {
    const result = await roadmapService.postponeDay(
      req.validatedParams.dayId,
      req.validatedBody
    );
    invalidateRoadmapCaches();
    res.json({ success: true, data: result });
  })
);

router.post(
  '/:id/modules',
  validateParams(uuidParamsSchema),
  validateBody(createModuleSchema),
  asyncHandler(async (req, res) => {
    const mod = await roadmapService.addModuleToRoadmap(
      req.validatedParams.id,
      req.validatedBody
    );
    invalidateRoadmapCaches();
    res.status(201).json({ success: true, data: mod });
  })
);

router.post(
  '/:id/days',
  validateParams(uuidParamsSchema),
  validateBody(createDaySchema),
  asyncHandler(async (req, res) => {
    const day = await roadmapService.addDayToRoadmap(
      req.validatedParams.id,
      req.validatedBody
    );
    invalidateRoadmapCaches();
    res.status(201).json({ success: true, data: day });
  })
);

router.post(
  '/days/:dayId/tasks',
  validateParams(dayIdParamsSchema),
  validateBody(createTaskSchema),
  asyncHandler(async (req, res) => {
    const task = await roadmapService.addTaskToDay(
      req.validatedParams.dayId,
      req.validatedBody
    );
    invalidateRoadmapCaches();
    res.status(201).json({ success: true, data: task });
  })
);

router.delete(
  '/:id',
  validateParams(uuidParamsSchema),
  asyncHandler(async (req, res) => {
    const result = await roadmapService.deleteRoadmap(req.validatedParams.id);
    invalidateRoadmapCaches();
    res.json({ success: true, data: result });
  })
);

export default router;
