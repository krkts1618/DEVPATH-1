import { Router } from 'express';
import { z } from 'zod';
import prisma from '../config/prisma.js';
import { appAccessSecretGuard } from '../middleware/authSecret.middleware.js';
import { asyncHandler } from '../middleware/error.middleware.js';
import { validateBody, validateParams } from '../middleware/validate.middleware.js';
import potdService from '../services/potd.service.js';
import roadmapService from '../services/roadmap.service.js';
import {
  getISTClockNow,
  getISTDateString,
  IST_TIMEZONE,
} from '../utils/istDate.util.js';
import queryCache, {
  CACHE_PREFIXES,
  invalidateWorkspaceRelated,
} from '../utils/queryCache.js';

import analyticsRoutes from './analytics.routes.js';
import calendarRoutes from './calendar.routes.js';
import dsaRoutes from './dsa.routes.js';
import focusRoutes from './focus.routes.js';
import noteRoutes from './note.routes.js';
import plannerRoutes from './planner.routes.js';
import projectRoutes from './project.routes.js';
import revisionRoutes from './revision.routes.js';
import roadmapRoutes from './roadmap.routes.js';
import settingsRoutes from './settings.routes.js';
import workspaceRoutes from './workspace.routes.js';

const router = Router();

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

// Enforce x-app-access-secret on every mutating /api/* route
router.use((req, res, next) => {
  if (MUTATING_METHODS.has(req.method)) {
    return appAccessSecretGuard(req, res, next);
  }
  return next();
});

router.get(
  '/health',
  asyncHandler(async (_req, res) => {
    await prisma.$queryRaw`SELECT 1`;
    const istNow = getISTClockNow();

    res.json({
      success: true,
      data: {
        status: 'ok',
        service: 'devpath-v2-server',
        timezone: IST_TIMEZONE,
        istDate: istNow.dateString,
        istTime: istNow.timeString,
        cache: queryCache.getStats(),
      },
    });
  })
);

const idParamSchema = z.object({ id: z.string().uuid('Invalid ID') });
const toggleSchema = z.object({ isCompleted: z.boolean().optional() }).optional().default({});
const postponeSchema = z.object({ reason: z.string().trim().max(500).optional() }).optional().default({});

function invalidateRoadmapAndWorkspace() {
  queryCache.invalidatePrefix(CACHE_PREFIXES.ROADMAPS);
  invalidateWorkspaceRelated();
}

router.post(
  '/tasks/:id/toggle',
  validateParams(idParamSchema),
  validateBody(toggleSchema),
  asyncHandler(async (req, res) => {
    const result = await roadmapService.toggleTaskCompletion(
      req.validatedParams.id,
      req.validatedBody?.isCompleted
    );
    invalidateRoadmapAndWorkspace();
    res.json({ success: true, data: result });
  })
);

router.post(
  '/tasks/:id/postpone',
  validateParams(idParamSchema),
  validateBody(postponeSchema),
  asyncHandler(async (req, res) => {
    const result = await roadmapService.postponeTask(
      req.validatedParams.id,
      req.validatedBody
    );
    invalidateRoadmapAndWorkspace();
    res.json({ success: true, data: result });
  })
);

router.post(
  '/days/:id/postpone',
  validateParams(idParamSchema),
  validateBody(postponeSchema),
  asyncHandler(async (req, res) => {
    const result = await roadmapService.postponeDay(
      req.validatedParams.id,
      req.validatedBody
    );
    invalidateRoadmapAndWorkspace();
    res.json({ success: true, data: result });
  })
);

router.get(
  '/potd/today',
  asyncHandler(async (_req, res) => {
    const istDate = getISTDateString();
    const cacheKey = `${CACHE_PREFIXES.DSA}potd:${istDate}`;
    const potd = await queryCache.getOrSet(cacheKey, () =>
      potdService.getOrCreateTodayPotd(istDate)
    );
    res.json({ success: true, data: potd });
  })
);

router.use('/workspace', workspaceRoutes);
router.use('/roadmaps', roadmapRoutes);
router.use('/planner', plannerRoutes);
router.use('/dsa', dsaRoutes);
router.use('/dsa-vault', dsaRoutes);
router.use('/revisions', revisionRoutes);
router.use('/notes', noteRoutes);
router.use('/projects', projectRoutes);
router.use('/focus', focusRoutes);
router.use('/calendar', calendarRoutes);
router.use('/analytics', analyticsRoutes);
router.use('/settings', settingsRoutes);

export default router;
