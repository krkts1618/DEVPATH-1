import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../middleware/error.middleware.js';
import {
  validateBody,
  validateParams,
  validateQuery,
} from '../middleware/validate.middleware.js';
import plannerService from '../services/planner.service.js';
import streakService from '../services/streak.service.js';
import {
  addISTDays,
  getISTDateString,
  IST_DATE_REGEX,
} from '../utils/istDate.util.js';
import queryCache, {
  CACHE_PREFIXES,
  invalidateWorkspaceRelated,
} from '../utils/queryCache.js';

const router = Router();

const dateQuerySchema = z.object({
  date: z.string().regex(IST_DATE_REGEX).optional(),
});

const rangeQuerySchema = z.object({
  startDate: z.string().regex(IST_DATE_REGEX).optional(),
  endDate: z.string().regex(IST_DATE_REGEX).optional(),
});

const uuidParamsSchema = z.object({
  id: z.string().uuid('Invalid ID'),
});

const restDateParamsSchema = z.object({
  restDate: z.string().regex(IST_DATE_REGEX, 'restDate must be YYYY-MM-DD'),
});

const createPersonalTaskSchema = z.object({
  title: z.string().trim().min(1).max(300),
  scheduledDate: z.string().regex(IST_DATE_REGEX).optional(),
  priority: z.enum(['low', 'medium', 'high']).optional().default('medium'),
});

const updatePersonalTaskSchema = z.object({
  title: z.string().trim().min(1).max(300).optional(),
  scheduledDate: z.string().regex(IST_DATE_REGEX).optional(),
  priority: z.enum(['low', 'medium', 'high']).optional(),
  isCompleted: z.boolean().optional(),
});

const createRestDaySchema = z.object({
  restDate: z.string().regex(IST_DATE_REGEX),
  note: z.string().trim().max(500).optional().nullable(),
});

const createAssessmentSchema = z.object({
  weekKey: z
    .string()
    .regex(/^\d{4}-W\d{2}$/, 'weekKey must be YYYY-Www')
    .optional(),
  topic: z.string().trim().min(1).max(200),
  rating: z.enum(['understood', 'needs_revision', 'difficult']),
  mistakes: z.string().trim().max(2000).optional().nullable(),
  weakAreas: z.string().trim().max(2000).optional().nullable(),
  nextWeekGoal: z.string().trim().max(2000).optional().nullable(),
});

const rebalanceBodySchema = z
  .object({
    date: z.string().regex(IST_DATE_REGEX).optional(),
  })
  .optional()
  .default({});

function invalidatePlannerCaches() {
  queryCache.invalidatePrefix(CACHE_PREFIXES.ROADMAPS);
  invalidateWorkspaceRelated();
}

router.get(
  '/today',
  validateQuery(dateQuerySchema),
  asyncHandler(async (req, res) => {
    const istDate = req.validatedQuery.date || getISTDateString();
    const cacheKey = `${CACHE_PREFIXES.PLANNER}today:${istDate}`;

    const data = await queryCache.getOrSet(cacheKey, () =>
      plannerService.getPlannerForDate(istDate)
    );

    res.json({ success: true, data });
  })
);

router.get(
  '/range',
  validateQuery(rangeQuerySchema),
  asyncHandler(async (req, res) => {
    const today = getISTDateString();
    const startDate = req.validatedQuery.startDate || today;
    const endDate = req.validatedQuery.endDate || addISTDays(startDate, 6);
    const cacheKey = `${CACHE_PREFIXES.PLANNER}range:${startDate}:${endDate}`;

    const data = await queryCache.getOrSet(cacheKey, () =>
      plannerService.getPlannerRange(startDate, endDate)
    );

    res.json({ success: true, data });
  })
);

router.get(
  '/weekend-review',
  validateQuery(dateQuerySchema),
  asyncHandler(async (req, res) => {
    const istDate = req.validatedQuery.date || getISTDateString();
    const cacheKey = `${CACHE_PREFIXES.PLANNER}weekend:${istDate}`;

    const data = await queryCache.getOrSet(cacheKey, () =>
      plannerService.getWeekendReviewData(istDate)
    );

    res.json({ success: true, data });
  })
);

router.post(
  '/rebalance',
  validateBody(rebalanceBodySchema),
  asyncHandler(async (req, res) => {
    const istDate = req.validatedBody?.date || getISTDateString();
    const result = await plannerService.rebalanceOverdueQueue(istDate);
    await streakService.evaluateAndApplyFreezes(istDate);
    invalidatePlannerCaches();
    res.json({ success: true, data: result });
  })
);

router.post(
  '/personal-tasks',
  validateBody(createPersonalTaskSchema),
  asyncHandler(async (req, res) => {
    const task = await plannerService.createPersonalTask({
      ...req.validatedBody,
      scheduledDate: req.validatedBody.scheduledDate || getISTDateString(),
    });
    invalidatePlannerCaches();
    res.status(201).json({ success: true, data: task });
  })
);

router.patch(
  '/personal-tasks/:id',
  validateParams(uuidParamsSchema),
  validateBody(updatePersonalTaskSchema),
  asyncHandler(async (req, res) => {
    const task = await plannerService.updatePersonalTask(
      req.validatedParams.id,
      req.validatedBody
    );
    invalidatePlannerCaches();
    res.json({ success: true, data: task });
  })
);

router.delete(
  '/personal-tasks/:id',
  validateParams(uuidParamsSchema),
  asyncHandler(async (req, res) => {
    const result = await plannerService.deletePersonalTask(req.validatedParams.id);
    invalidatePlannerCaches();
    res.json({ success: true, data: result });
  })
);

router.post(
  '/rest-days',
  validateBody(createRestDaySchema),
  asyncHandler(async (req, res) => {
    const restDay = await plannerService.createRestDay(req.validatedBody);
    invalidatePlannerCaches();
    res.status(201).json({ success: true, data: restDay });
  })
);

router.delete(
  '/rest-days/:restDate',
  validateParams(restDateParamsSchema),
  asyncHandler(async (req, res) => {
    const result = await plannerService.deleteRestDay(
      req.validatedParams.restDate
    );
    invalidatePlannerCaches();
    res.json({ success: true, data: result });
  })
);

router.post(
  '/assessments',
  validateBody(createAssessmentSchema),
  asyncHandler(async (req, res) => {
    const assessment = await plannerService.createTopicAssessment(
      req.validatedBody
    );
    invalidatePlannerCaches();
    res.status(201).json({ success: true, data: assessment });
  })
);

export default router;
