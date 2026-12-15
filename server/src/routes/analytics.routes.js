import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../middleware/error.middleware.js';
import { validateQuery } from '../middleware/validate.middleware.js';
import analyticsRepository from '../repositories/analytics.repository.js';
import streakService from '../services/streak.service.js';
import { getISTDateString, IST_DATE_REGEX } from '../utils/istDate.util.js';
import queryCache, { CACHE_PREFIXES } from '../utils/queryCache.js';

const router = Router();

const analyticsQuerySchema = z.object({
  range: z.enum(['7d', '30d', '90d', '6m', '12m', 'all']).optional().default('30d'),
  startDate: z.string().regex(IST_DATE_REGEX).optional(),
  endDate: z.string().regex(IST_DATE_REGEX).optional(),
});

/**
 * GET /api/analytics
 * Uses 1 single PostgreSQL CTE query for analytics + 1 single query for streak summary (<= 2 total DB queries).
 */
router.get(
  '/',
  validateQuery(analyticsQuerySchema),
  asyncHandler(async (req, res) => {
    const { range, startDate, endDate } = req.validatedQuery;
    const istDate = getISTDateString();
    const cacheKey = `${CACHE_PREFIXES.ANALYTICS}${range}:${startDate || ''}:${endDate || ''}:${istDate}`;

    const data = await queryCache.getOrSet(cacheKey, async () => {
      const [analytics, streak] = await Promise.all([
        analyticsRepository.getAnalyticsData({ range, startDate, endDate }),
        streakService.getStreakSummary(istDate),
      ]);

      return {
        ...analytics,
        streak,
      };
    });

    res.json({ success: true, data });
  })
);

/**
 * GET /api/analytics/heatmap
 * Single PostgreSQL CTE across the past 365 IST calendar days.
 */
router.get(
  '/heatmap',
  asyncHandler(async (_req, res) => {
    const todayIST = getISTDateString();
    const cacheKey = `${CACHE_PREFIXES.ANALYTICS}heatmap:${todayIST}`;

    const data = await queryCache.getOrSet(cacheKey, () =>
      analyticsRepository.getActivityHeatmap(todayIST)
    );

    res.json({ success: true, data });
  })
);

export default router;
