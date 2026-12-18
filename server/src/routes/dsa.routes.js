import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../middleware/error.middleware.js';
import {
  validateBody,
  validateParams,
  validateQuery,
} from '../middleware/validate.middleware.js';
import dsaService from '../services/dsa.service.js';
import potdService from '../services/potd.service.js';
import { getISTDateString, IST_DATE_REGEX } from '../utils/istDate.util.js';
import queryCache, { CACHE_PREFIXES } from '../utils/queryCache.js';

const router = Router();

const uuidParamsSchema = z.object({
  id: z.string().uuid('Invalid DSA problem ID'),
});

const potdIdParamsSchema = z.object({
  potdId: z.string().uuid('Invalid POTD ID'),
});

const listQuerySchema = z.object({
  pattern: z.string().trim().min(1).optional(),
  difficulty: z.enum(['Easy', 'Medium', 'Hard']).optional(),
  platform: z.string().trim().min(1).optional(),
  status: z.enum(['unsolved', 'solved', 'needs_resolve']).optional(),
  needsResolve: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  search: z.string().trim().min(1).optional(),
});

const createDsaSchema = z.object({
  title: z.string().trim().min(1).max(200),
  platform: z.enum([
    'LeetCode',
    'Codeforces',
    'GeeksforGeeks',
    'CodeChef',
    'AtCoder',
    'Other',
  ]),
  problemUrl: z.string().trim().url().optional().nullable(),
  difficulty: z.enum(['Easy', 'Medium', 'Hard']),
  pattern: z.string().trim().min(1).max(100),
  status: z.enum(['unsolved', 'solved', 'needs_resolve']).optional(),
  language: z.string().trim().max(40).optional(),
  solutionCode: z.string().max(100000).optional().nullable(),
  approachNotes: z.string().max(20000).optional().nullable(),
  timeComplexity: z.string().trim().max(50).optional().nullable(),
  spaceComplexity: z.string().trim().max(50).optional().nullable(),
  notes: z.string().trim().max(10000).optional().nullable(),
  needsResolve: z.boolean().optional().default(false),
  solvedAt: z.string().regex(IST_DATE_REGEX).optional(),
});

const updateDsaSchema = createDsaSchema.partial();

const solvePayloadSchema = z.object({
  language: z.string().trim().min(1).max(40).default('Java'),
  solutionCode: z.string().max(100000).optional().nullable(),
  approachNotes: z.string().max(20000).optional().nullable(),
  timeComplexity: z.string().trim().max(60).optional().nullable(),
  spaceComplexity: z.string().trim().max(60).optional().nullable(),
  confidenceRating: z.enum(['struggled', 'needed_hint', 'mastered']),
});

const assignPotdSchema = z.object({
  problemId: z.string().uuid().optional(),
  pattern: z.string().trim().min(1).optional(),
  randomNew: z.boolean().optional(),
});

const bulkImportSchema = z.object({
  problems: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(200),
        platform: z.string().trim().min(1).max(60),
        problemUrl: z.string().trim().optional().nullable(),
        difficulty: z.string().trim().min(1).max(40),
        pattern: z.string().trim().min(1).max(120),
      })
    )
    .optional()
    .default([]),
  rawText: z.string().max(500000).optional().default(''),
});

function invalidateDsaCaches() {
  queryCache.invalidatePrefixes([
    CACHE_PREFIXES.DSA,
    CACHE_PREFIXES.ANALYTICS,
    CACHE_PREFIXES.REVISIONS,
    CACHE_PREFIXES.WORKSPACE,
  ]);
}

async function handleGetTodayPotd(_req, res) {
  const istDate = getISTDateString();
  const cacheKey = `${CACHE_PREFIXES.DSA}potd:${istDate}`;
  const potd = await queryCache.getOrSet(cacheKey, () =>
    potdService.getOrCreateTodayPotd(istDate)
  );
  res.json({ success: true, data: potd });
}

router.get('/potd', asyncHandler(handleGetTodayPotd));
router.get('/potd/today', asyncHandler(handleGetTodayPotd));

router.post(
  '/potd/assign',
  validateBody(assignPotdSchema),
  asyncHandler(async (req, res) => {
    const potd = await potdService.setManualPotd(req.validatedBody);
    invalidateDsaCaches();
    res.json({ success: true, data: potd });
  })
);

router.post(
  '/potd/:potdId/submit',
  validateParams(potdIdParamsSchema),
  validateBody(solvePayloadSchema),
  asyncHandler(async (req, res) => {
    const result = await potdService.submitPotdSolution(
      req.validatedParams.potdId,
      req.validatedBody
    );
    invalidateDsaCaches();
    res.json({ success: true, data: result });
  })
);

router.get(
  '/matrix',
  asyncHandler(async (_req, res) => {
    const istDate = getISTDateString();
    const cacheKey = `${CACHE_PREFIXES.DSA}matrix:${istDate}`;
    const matrix = await queryCache.getOrSet(cacheKey, () =>
      potdService.getPatternMatrix(istDate)
    );
    res.json({ success: true, data: matrix });
  })
);

router.post(
  '/bulk-import',
  validateBody(bulkImportSchema),
  asyncHandler(async (req, res) => {
    const result = await potdService.bulkImportProblems(req.validatedBody);
    invalidateDsaCaches();
    res.status(201).json({ success: true, data: result });
  })
);

router.get(
  '/',
  validateQuery(listQuerySchema),
  asyncHandler(async (req, res) => {
    const filters = req.validatedQuery;
    const cacheKey = `${CACHE_PREFIXES.DSA}list:${JSON.stringify(filters)}`;

    const problems = await queryCache.getOrSet(cacheKey, () =>
      dsaService.listProblems(filters)
    );

    res.json({ success: true, data: problems });
  })
);

router.get(
  '/stats',
  asyncHandler(async (_req, res) => {
    const cacheKey = `${CACHE_PREFIXES.DSA}stats`;
    const stats = await queryCache.getOrSet(cacheKey, () =>
      dsaService.getDsaStats()
    );
    res.json({ success: true, data: stats });
  })
);

router.post(
  '/',
  validateBody(createDsaSchema),
  asyncHandler(async (req, res) => {
    const problem = await dsaService.createProblem(req.validatedBody);
    invalidateDsaCaches();
    res.status(201).json({ success: true, data: problem });
  })
);

router.post(
  '/:id/solve',
  validateParams(uuidParamsSchema),
  validateBody(solvePayloadSchema),
  asyncHandler(async (req, res) => {
    const result = await potdService.solveProblemDirect(
      req.validatedParams.id,
      req.validatedBody
    );
    invalidateDsaCaches();
    res.json({ success: true, data: result });
  })
);

router.patch(
  '/:id',
  validateParams(uuidParamsSchema),
  validateBody(updateDsaSchema),
  asyncHandler(async (req, res) => {
    const problem = await dsaService.updateProblem(
      req.validatedParams.id,
      req.validatedBody
    );
    invalidateDsaCaches();
    res.json({ success: true, data: problem });
  })
);

router.delete(
  '/:id',
  validateParams(uuidParamsSchema),
  asyncHandler(async (req, res) => {
    const result = await dsaService.deleteProblem(req.validatedParams.id);
    invalidateDsaCaches();
    res.json({ success: true, data: result });
  })
);

export default router;
