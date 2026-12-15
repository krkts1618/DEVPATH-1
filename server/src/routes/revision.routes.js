import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../middleware/error.middleware.js';
import {
  validateBody,
  validateParams,
  validateQuery,
} from '../middleware/validate.middleware.js';
import revisionService from '../services/revision.service.js';
import { IST_DATE_REGEX } from '../utils/istDate.util.js';
import queryCache, { CACHE_PREFIXES } from '../utils/queryCache.js';

const router = Router();

const uuidParamsSchema = z.object({
  id: z.string().uuid('Invalid revision schedule ID'),
});

const listQuerySchema = z.object({
  sourceType: z.enum(['task', 'note', 'dsa', 'vocab']).optional(),
  dueOnly: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});

const createRevisionSchema = z.object({
  topicTitle: z.string().trim().min(1).max(250),
  sourceType: z.enum(['task', 'note', 'dsa', 'vocab']),
  sourceId: z.string().trim().min(1).optional().nullable(),
  frontText: z.string().trim().max(5000).optional().nullable(),
  backText: z.string().trim().max(5000).optional().nullable(),
  stage: z.number().int().min(1).max(5).optional().default(1),
  nextReviewDate: z.string().regex(IST_DATE_REGEX).optional(),
});

const reviewBodySchema = z.object({
  rating: z.enum(['again', 'hard', 'good', 'easy']),
  durationSeconds: z.number().int().min(0).max(86400).optional().default(0),
});

function invalidateRevisionCaches() {
  queryCache.invalidatePrefixes([
    CACHE_PREFIXES.REVISIONS,
    CACHE_PREFIXES.WORKSPACE,
    CACHE_PREFIXES.PLANNER,
  ]);
}

router.get(
  '/',
  validateQuery(listQuerySchema),
  asyncHandler(async (req, res) => {
    const filters = req.validatedQuery;
    const cacheKey = `${CACHE_PREFIXES.REVISIONS}list:${JSON.stringify(filters)}`;

    const items = await queryCache.getOrSet(cacheKey, () =>
      revisionService.listRevisions(filters)
    );

    res.json({ success: true, data: items });
  })
);

router.get(
  '/due',
  asyncHandler(async (_req, res) => {
    const cacheKey = `${CACHE_PREFIXES.REVISIONS}due`;
    const items = await queryCache.getOrSet(cacheKey, () =>
      revisionService.getDueRevisions()
    );
    res.json({ success: true, data: items });
  })
);

router.post(
  '/',
  validateBody(createRevisionSchema),
  asyncHandler(async (req, res) => {
    const item = await revisionService.createRevision(req.validatedBody);
    invalidateRevisionCaches();
    res.status(201).json({ success: true, data: item });
  })
);

router.post(
  '/:id/review',
  validateParams(uuidParamsSchema),
  validateBody(reviewBodySchema),
  asyncHandler(async (req, res) => {
    const result = await revisionService.reviewRevision(
      req.validatedParams.id,
      req.validatedBody
    );
    invalidateRevisionCaches();
    res.json({ success: true, data: result });
  })
);

router.delete(
  '/:id',
  validateParams(uuidParamsSchema),
  asyncHandler(async (req, res) => {
    const result = await revisionService.deleteRevision(req.validatedParams.id);
    invalidateRevisionCaches();
    res.json({ success: true, data: result });
  })
);

export default router;
