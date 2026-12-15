import { Router } from 'express';
import { z } from 'zod';
import prisma from '../config/prisma.js';
import { AppError, asyncHandler } from '../middleware/error.middleware.js';
import {
  validateBody,
  validateParams,
  validateQuery,
} from '../middleware/validate.middleware.js';
import workspaceRepository from '../repositories/workspace.repository.js';
import potdService from '../services/potd.service.js';
import streakService from '../services/streak.service.js';
import {
  addISTDays,
  getISTDateString,
  IST_DATE_REGEX,
} from '../utils/istDate.util.js';
import queryCache, { CACHE_PREFIXES } from '../utils/queryCache.js';

const router = Router();

const todayQuerySchema = z.object({
  date: z
    .string()
    .regex(IST_DATE_REGEX, 'date must be YYYY-MM-DD in IST')
    .optional(),
});

const vocabIdParamsSchema = z.object({
  id: z.string().uuid('Invalid vocabulary word ID'),
});

const queueBodySchema = z.object({
  id: z.string().uuid('Invalid vocabulary word ID'),
});

/**
 * GET /api/workspace/today
 * Uses at most 2 concurrent DB queries on cache miss:
 * 1) Single PostgreSQL CTE for workspace snapshot
 * 2) Single PostgreSQL CTE for 5-Day Learning Week streak summary
 */
router.get(
  '/today',
  validateQuery(todayQuerySchema),
  asyncHandler(async (req, res) => {
    const istDate = req.validatedQuery.date || getISTDateString();
    const cacheKey = `${CACHE_PREFIXES.WORKSPACE}today:${istDate}`;

    const data = await queryCache.getOrSet(cacheKey, async () => {
      const [workspace, streak] = await Promise.all([
        workspaceRepository.getTodayWorkspace(istDate),
        streakService.getStreakSummary(istDate),
      ]);

      let todayPotd = workspace.todayPotd;
      if (!todayPotd) {
        todayPotd = await potdService.getOrAssignTodayPotd(istDate);
      }

      return {
        ...workspace,
        todayPotd,
        streak,
      };
    });

    res.json({
      success: true,
      data,
    });
  })
);

/**
 * GET /api/workspace/daily-vocab
 * Deterministically returns 5 English-Telugu words assigned to todayIST,
 * assigning 5 unlearned words if none are tagged for todayIST yet.
 */
router.get(
  '/daily-vocab',
  asyncHandler(async (_req, res) => {
    const todayIST = getISTDateString();
    const cacheKey = `${CACHE_PREFIXES.WORKSPACE}daily-vocab:${todayIST}`;

    const data = await queryCache.getOrSet(cacheKey, async () => {
      let words = await prisma.vocabWord.findMany({
        where: { istAssignedDate: todayIST },
        orderBy: { word: 'asc' },
        take: 5,
      });

      if (words.length === 0) {
        let candidates = await prisma.vocabWord.findMany({
          where: { istAssignedDate: null },
          orderBy: { word: 'asc' },
          take: 5,
        });

        // If all seeded words were assigned on previous days, recycle oldest assigned dates
        if (candidates.length < 5) {
          const extra = await prisma.vocabWord.findMany({
            where: {
              istAssignedDate: { not: null },
              id: { notIn: candidates.map((c) => c.id) },
            },
            orderBy: [{ istAssignedDate: 'asc' }, { word: 'asc' }],
            take: 5 - candidates.length,
          });
          candidates = [...candidates, ...extra];
        }

        if (candidates.length > 0) {
          const ids = candidates.map((c) => c.id);
          await prisma.vocabWord.updateMany({
            where: { id: { in: ids } },
            data: { istAssignedDate: todayIST },
          });
          words = await prisma.vocabWord.findMany({
            where: { id: { in: ids } },
            orderBy: { word: 'asc' },
          });
        }
      }

      return {
        istDate: todayIST,
        words,
      };
    });

    res.json({ success: true, data });
  })
);

async function queueVocabWord(wordId) {
  const todayIST = getISTDateString();

  const result = await prisma.$transaction(async (tx) => {
    const word = await tx.vocabWord.findUnique({ where: { id: wordId } });
    if (!word) {
      throw new AppError('Vocabulary word not found.', 404, 'NOT_FOUND');
    }

    const updatedWord = await tx.vocabWord.update({
      where: { id: wordId },
      data: {
        isQueued: true,
        istAssignedDate: word.istAssignedDate || todayIST,
      },
    });

    const frontText = `${word.word} (${word.partOfSpeech})`;
    const backText = `${word.teluguMeaning} — ${word.englishDefinition}\nExample: ${word.exampleSentence}`;

    const existingRev = await tx.revisionSchedule.findFirst({
      where: { sourceType: 'vocab', sourceId: word.id },
    });

    const revision = existingRev
      ? await tx.revisionSchedule.update({
          where: { id: existingRev.id },
          data: {
            topicTitle: word.word,
            frontText,
            backText,
            stage: 1,
            nextReviewDate: addISTDays(todayIST, 1),
          },
        })
      : await tx.revisionSchedule.create({
          data: {
            topicTitle: word.word,
            sourceType: 'vocab',
            sourceId: word.id,
            frontText,
            backText,
            stage: 1,
            nextReviewDate: addISTDays(todayIST, 1),
          },
        });

    return { word: updatedWord, revision };
  });

  queryCache.invalidatePrefixes([
    CACHE_PREFIXES.WORKSPACE,
    CACHE_PREFIXES.REVISIONS,
    CACHE_PREFIXES.CALENDAR,
    CACHE_PREFIXES.PLANNER,
  ]);

  return result;
}

router.post(
  '/daily-vocab/:id/queue',
  validateParams(vocabIdParamsSchema),
  asyncHandler(async (req, res) => {
    const result = await queueVocabWord(req.validatedParams.id);
    res.status(201).json({ success: true, data: result });
  })
);

router.post(
  '/daily-vocab/queue',
  validateBody(queueBodySchema),
  asyncHandler(async (req, res) => {
    const result = await queueVocabWord(req.validatedBody.id);
    res.status(201).json({ success: true, data: result });
  })
);

export default router;
