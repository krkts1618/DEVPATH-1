import { Router } from 'express';
import { z } from 'zod';
import prisma from '../config/prisma.js';
import { AppError, asyncHandler } from '../middleware/error.middleware.js';
import {
  validateBody,
  validateParams,
  validateQuery,
} from '../middleware/validate.middleware.js';
import backupService, { backupImportSchema } from '../services/backup.service.js';
import queryCache, {
  CACHE_PREFIXES,
  invalidateWorkspaceRelated,
} from '../utils/queryCache.js';

const router = Router();

const DEFAULT_SETTINGS = {
  id: 'default',
  dailyTarget: 3,
  theme: 'dark',
  accentColor: 'forest',
  quietHoursStart: null,
  quietHoursEnd: null,
};

const timeRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

const updateSettingsSchema = z.object({
  dailyTarget: z.number().int().min(1).max(20).optional(),
  theme: z.enum(['dark', 'light', 'system']).optional(),
  accentColor: z.string().trim().min(1).max(40).optional(),
  quietHoursStart: z.string().regex(timeRegex).nullable().optional(),
  quietHoursEnd: z.string().regex(timeRegex).nullable().optional(),
});

const notificationsQuerySchema = z.object({
  unreadOnly: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  limit: z.coerce.number().int().min(1).max(100).optional().default(30),
});

const uuidParamsSchema = z.object({
  id: z.string().uuid('Invalid notification ID'),
});

/**
 * GET /api/settings
 * Strictly read-only: returns defaults in-memory if singleton row does not exist yet.
 */
router.get(
  '/',
  asyncHandler(async (_req, res) => {
    const cacheKey = `${CACHE_PREFIXES.SETTINGS}default`;
    const settings = await queryCache.getOrSet(cacheKey, async () => {
      const row = await prisma.appSettings.findUnique({
        where: { id: 'default' },
      });
      return row ?? DEFAULT_SETTINGS;
    });

    res.json({ success: true, data: settings });
  })
);

async function upsertSettingsHandler(req, res) {
  const updated = await prisma.appSettings.upsert({
    where: { id: 'default' },
    update: req.validatedBody,
    create: {
      ...DEFAULT_SETTINGS,
      ...req.validatedBody,
    },
  });

  queryCache.invalidatePrefix(CACHE_PREFIXES.SETTINGS);
  invalidateWorkspaceRelated();

  res.json({ success: true, data: updated });
}

router.patch(
  '/',
  validateBody(updateSettingsSchema),
  asyncHandler(upsertSettingsHandler)
);

router.post(
  '/',
  validateBody(updateSettingsSchema),
  asyncHandler(upsertSettingsHandler)
);

router.get(
  '/notifications',
  validateQuery(notificationsQuerySchema),
  asyncHandler(async (req, res) => {
    const { unreadOnly, limit } = req.validatedQuery;
    const cacheKey = `${CACHE_PREFIXES.SETTINGS}notifications:${Boolean(unreadOnly)}:${limit}`;

    const data = await queryCache.getOrSet(cacheKey, async () => {
      const [items, unreadCount] = await Promise.all([
        prisma.notificationItem.findMany({
          where: unreadOnly ? { isRead: false } : {},
          orderBy: { createdAt: 'desc' },
          take: limit,
        }),
        prisma.notificationItem.count({
          where: { isRead: false },
        }),
      ]);

      return { items, unreadCount };
    });

    res.json({ success: true, data });
  })
);

router.patch(
  '/notifications/:id/read',
  validateParams(uuidParamsSchema),
  asyncHandler(async (req, res) => {
    const { id } = req.validatedParams;
    const existing = await prisma.notificationItem.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError('Notification not found.', 404, 'NOT_FOUND');
    }

    const updated = await prisma.notificationItem.update({
      where: { id },
      data: { isRead: true },
    });

    queryCache.invalidatePrefix(CACHE_PREFIXES.SETTINGS);
    res.json({ success: true, data: updated });
  })
);

router.post(
  '/notifications/read-all',
  asyncHandler(async (_req, res) => {
    const result = await prisma.notificationItem.updateMany({
      where: { isRead: false },
      data: { isRead: true },
    });

    queryCache.invalidatePrefix(CACHE_PREFIXES.SETTINGS);
    res.json({
      success: true,
      data: { updatedCount: result.count },
    });
  })
);

router.get(
  '/export-backup',
  asyncHandler(async (_req, res) => {
    const backup = await backupService.exportFullBackup();
    res.json({ success: true, data: backup });
  })
);

router.post(
  '/import-backup',
  validateBody(backupImportSchema),
  asyncHandler(async (req, res) => {
    const result = await backupService.importFullBackup(req.validatedBody);
    res.json({ success: true, data: result });
  })
);

export default router;
