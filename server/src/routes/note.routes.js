import { Router } from 'express';
import { z } from 'zod';
import prisma from '../config/prisma.js';
import { AppError, asyncHandler } from '../middleware/error.middleware.js';
import {
  validateBody,
  validateParams,
  validateQuery,
} from '../middleware/validate.middleware.js';
import { addISTDays, getISTDateString } from '../utils/istDate.util.js';
import queryCache, { CACHE_PREFIXES } from '../utils/queryCache.js';

const router = Router();

const uuidParamsSchema = z.object({
  id: z.string().uuid('Invalid note ID'),
});

const attachmentParamsSchema = z.object({
  id: z.string().uuid('Invalid note ID'),
  attachmentId: z.string().uuid('Invalid attachment ID'),
});

const listQuerySchema = z.object({
  isArchived: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  isPinned: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  isFavorite: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  templateType: z
    .enum(['blank', 'dsa_pattern', 'system_design', 'vocab'])
    .optional(),
  roadmapId: z.string().uuid().optional(),
  projectId: z.string().uuid().optional(),
  tag: z.string().trim().min(1).optional(),
  search: z.string().trim().min(1).optional(),
});

const createNoteSchema = z.object({
  title: z.string().trim().min(1).max(250),
  content: z.string().max(100000),
  templateType: z
    .enum(['blank', 'dsa_pattern', 'system_design', 'vocab'])
    .optional()
    .default('blank'),
  isPinned: z.boolean().optional().default(false),
  isFavorite: z.boolean().optional().default(false),
  isArchived: z.boolean().optional().default(false),
  roadmapId: z.string().uuid().optional().nullable(),
  roadmapDayId: z.string().uuid().optional().nullable(),
  roadmapTaskId: z.string().uuid().optional().nullable(),
  projectId: z.string().uuid().optional().nullable(),
  tags: z.array(z.string().trim().min(1).max(60)).max(20).optional().default([]),
});

const updateNoteSchema = createNoteSchema.partial();

const createAttachmentSchema = z.object({
  storageUrl: z.string().trim().min(1).max(2000),
  fileName: z.string().trim().min(1).max(255),
  mimeType: z.string().trim().min(1).max(120),
  sizeBytes: z.number().int().min(0),
});

const NOTE_INCLUDE = {
  tags: {
    include: { tag: true },
  },
  attachments: {
    orderBy: { createdAt: 'desc' },
  },
};

function formatNote(note) {
  if (!note) return null;
  return {
    ...note,
    tags: note.tags.map((mapping) => mapping.tag),
  };
}

function invalidateNoteCaches() {
  queryCache.invalidatePrefixes([
    CACHE_PREFIXES.NOTES,
    CACHE_PREFIXES.PLANNER,
    CACHE_PREFIXES.PROJECTS,
  ]);
}

router.get(
  '/',
  validateQuery(listQuerySchema),
  asyncHandler(async (req, res) => {
    const q = req.validatedQuery;
    const cacheKey = `${CACHE_PREFIXES.NOTES}list:${JSON.stringify(q)}`;

    const notes = await queryCache.getOrSet(cacheKey, async () => {
      const where = {};
      if (typeof q.isArchived === 'boolean') where.isArchived = q.isArchived;
      if (typeof q.isPinned === 'boolean') where.isPinned = q.isPinned;
      if (typeof q.isFavorite === 'boolean') where.isFavorite = q.isFavorite;
      if (q.templateType) where.templateType = q.templateType;
      if (q.roadmapId) where.roadmapId = q.roadmapId;
      if (q.projectId) where.projectId = q.projectId;
      if (q.tag) {
        where.tags = {
          some: { tag: { name: q.tag.toLowerCase() } },
        };
      }
      if (q.search) {
        where.OR = [
          { title: { contains: q.search, mode: 'insensitive' } },
          { content: { contains: q.search, mode: 'insensitive' } },
        ];
      }

      const rows = await prisma.note.findMany({
        where,
        include: NOTE_INCLUDE,
        orderBy: [{ isPinned: 'desc' }, { updatedAt: 'desc' }],
      });

      return rows.map(formatNote);
    });

    res.json({ success: true, data: notes });
  })
);

router.get(
  '/:id',
  validateParams(uuidParamsSchema),
  asyncHandler(async (req, res) => {
    const { id } = req.validatedParams;
    const cacheKey = `${CACHE_PREFIXES.NOTES}detail:${id}`;

    const note = await queryCache.getOrSet(cacheKey, async () => {
      const found = await prisma.note.findUnique({
        where: { id },
        include: NOTE_INCLUDE,
      });
      if (!found) {
        throw new AppError('Note not found.', 404, 'NOT_FOUND');
      }
      return formatNote(found);
    });

    res.json({ success: true, data: note });
  })
);

async function ensureTags(tx, normalizedTags) {
  if (normalizedTags.length === 0) return [];
  await tx.noteTag.createMany({
    data: normalizedTags.map((name) => ({ name })),
    skipDuplicates: true,
  });
  return tx.noteTag.findMany({
    where: { name: { in: normalizedTags } },
  });
}

router.post(
  '/',
  validateBody(createNoteSchema),
  asyncHandler(async (req, res) => {
    const { tags, ...noteData } = req.validatedBody;
    const normalizedTags = [...new Set(tags.map((t) => t.toLowerCase()))];

    const created = await prisma.$transaction(async (tx) => {
      const tagRecords = await ensureTags(tx, normalizedTags);

      return tx.note.create({
        data: {
          ...noteData,
          tags: {
            create: tagRecords.map((tag) => ({ tagId: tag.id })),
          },
        },
        include: NOTE_INCLUDE,
      });
    });

    invalidateNoteCaches();
    res.status(201).json({ success: true, data: formatNote(created) });
  })
);

router.patch(
  '/:id',
  validateParams(uuidParamsSchema),
  validateBody(updateNoteSchema),
  asyncHandler(async (req, res) => {
    const { id } = req.validatedParams;
    const { tags, ...noteData } = req.validatedBody;

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.note.findUnique({ where: { id } });
      if (!existing) {
        throw new AppError('Note not found.', 404, 'NOT_FOUND');
      }

      if (Array.isArray(tags)) {
        const normalizedTags = [...new Set(tags.map((t) => t.toLowerCase()))];
        const tagRecords = await ensureTags(tx, normalizedTags);

        await tx.noteTagMapping.deleteMany({ where: { noteId: id } });
        if (tagRecords.length > 0) {
          await tx.noteTagMapping.createMany({
            data: tagRecords.map((tag) => ({ noteId: id, tagId: tag.id })),
            skipDuplicates: true,
          });
        }
      }

      return tx.note.update({
        where: { id },
        data: noteData,
        include: NOTE_INCLUDE,
      });
    });

    invalidateNoteCaches();
    res.json({ success: true, data: formatNote(updated) });
  })
);

router.delete(
  '/:id',
  validateParams(uuidParamsSchema),
  asyncHandler(async (req, res) => {
    const { id } = req.validatedParams;
    const existing = await prisma.note.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError('Note not found.', 404, 'NOT_FOUND');
    }
    await prisma.note.delete({ where: { id } });
    invalidateNoteCaches();
    res.json({ success: true, data: { deleted: true, id } });
  })
);

router.post(
  '/:id/attachments',
  validateParams(uuidParamsSchema),
  validateBody(createAttachmentSchema),
  asyncHandler(async (req, res) => {
    const { id } = req.validatedParams;
    const existing = await prisma.note.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError('Note not found.', 404, 'NOT_FOUND');
    }

    const attachment = await prisma.noteAttachment.create({
      data: {
        noteId: id,
        ...req.validatedBody,
      },
    });

    invalidateNoteCaches();
    res.status(201).json({ success: true, data: attachment });
  })
);

router.delete(
  '/:id/attachments/:attachmentId',
  validateParams(attachmentParamsSchema),
  asyncHandler(async (req, res) => {
    const { id, attachmentId } = req.validatedParams;
    const existing = await prisma.noteAttachment.findFirst({
      where: { id: attachmentId, noteId: id },
    });
    if (!existing) {
      throw new AppError('Note attachment not found.', 404, 'NOT_FOUND');
    }

    await prisma.noteAttachment.delete({ where: { id: attachmentId } });
    invalidateNoteCaches();
    res.json({ success: true, data: { deleted: true, id: attachmentId } });
  })
);

router.post(
  '/:id/to-revision',
  validateParams(uuidParamsSchema),
  asyncHandler(async (req, res) => {
    const { id } = req.validatedParams;
    const note = await prisma.note.findUnique({ where: { id } });
    if (!note) {
      throw new AppError('Note not found.', 404, 'NOT_FOUND');
    }

    const istDate = getISTDateString();
    const existing = await prisma.revisionSchedule.findFirst({
      where: { sourceType: 'note', sourceId: note.id },
    });

    const revision = existing
      ? await prisma.revisionSchedule.update({
          where: { id: existing.id },
          data: {
            topicTitle: note.title,
            frontText: note.title,
            backText: note.content.slice(0, 2000),
            nextReviewDate: istDate,
          },
        })
      : await prisma.revisionSchedule.create({
          data: {
            topicTitle: note.title,
            sourceType: note.templateType === 'vocab' ? 'vocab' : 'note',
            sourceId: note.id,
            frontText: note.title,
            backText: note.content.slice(0, 2000),
            stage: 1,
            nextReviewDate: addISTDays(istDate, 1),
          },
        });

    queryCache.invalidatePrefixes([
      CACHE_PREFIXES.REVISIONS,
      CACHE_PREFIXES.WORKSPACE,
      CACHE_PREFIXES.PLANNER,
    ]);

    res.status(201).json({ success: true, data: revision });
  })
);

export default router;
