import prisma from '../config/prisma.js';
import { AppError } from '../middleware/error.middleware.js';
import { addISTDays, getISTDateString } from '../utils/istDate.util.js';

// Spaced repetition intervals in days: 1=1d, 2=3d, 3=7d, 4=14d, 5=30d
export const STAGE_INTERVAL_DAYS = {
  1: 1,
  2: 3,
  3: 7,
  4: 14,
  5: 30,
};

export function computeNextStageAndDate(currentStage, rating, istDate = getISTDateString()) {
  let nextStage = currentStage;

  switch (rating) {
    case 'again':
      nextStage = 1;
      break;
    case 'hard':
      nextStage = Math.max(1, currentStage);
      break;
    case 'good':
      nextStage = Math.min(5, currentStage + 1);
      break;
    case 'easy':
      nextStage = Math.min(5, currentStage + 2);
      break;
    default:
      nextStage = currentStage;
  }

  const intervalDays =
    rating === 'hard' && currentStage === 1
      ? 1
      : STAGE_INTERVAL_DAYS[nextStage] ?? 1;

  return {
    nextStage,
    nextReviewDate: addISTDays(istDate, intervalDays),
  };
}

export async function listRevisions({ sourceType, dueOnly } = {}) {
  const istDate = getISTDateString();
  const where = {};

  if (sourceType) where.sourceType = sourceType;
  if (dueOnly) where.nextReviewDate = { lte: istDate };

  return prisma.revisionSchedule.findMany({
    where,
    orderBy: [{ nextReviewDate: 'asc' }, { updatedAt: 'desc' }],
  });
}

export async function getDueRevisions() {
  const istDate = getISTDateString();
  return prisma.revisionSchedule.findMany({
    where: { nextReviewDate: { lte: istDate } },
    orderBy: [{ nextReviewDate: 'asc' }, { stage: 'asc' }],
  });
}

export async function createRevision(data) {
  const istDate = getISTDateString();
  const stage = data.stage ?? 1;
  const nextReviewDate =
    data.nextReviewDate || addISTDays(istDate, STAGE_INTERVAL_DAYS[stage] ?? 1);

  return prisma.revisionSchedule.create({
    data: {
      topicTitle: data.topicTitle,
      sourceType: data.sourceType,
      sourceId: data.sourceId ?? null,
      frontText: data.frontText ?? null,
      backText: data.backText ?? null,
      stage,
      nextReviewDate,
    },
  });
}

export async function reviewRevision(id, { rating, durationSeconds = 0 }) {
  const istDate = getISTDateString();

  return prisma.$transaction(async (tx) => {
    const existing = await tx.revisionSchedule.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError('Revision schedule item not found.', 404, 'NOT_FOUND');
    }

    const { nextStage, nextReviewDate } = computeNextStageAndDate(
      existing.stage,
      rating,
      istDate
    );

    const [updatedSchedule, session] = await Promise.all([
      tx.revisionSchedule.update({
        where: { id },
        data: {
          stage: nextStage,
          nextReviewDate,
          lastRating: rating,
        },
      }),
      tx.revisionSession.create({
        data: {
          revisionScheduleId: id,
          rating,
          durationSeconds,
        },
      }),
    ]);

    return {
      schedule: updatedSchedule,
      session,
    };
  });
}

export async function deleteRevision(id) {
  const existing = await prisma.revisionSchedule.findUnique({ where: { id } });
  if (!existing) {
    throw new AppError('Revision schedule item not found.', 404, 'NOT_FOUND');
  }
  await prisma.revisionSchedule.delete({ where: { id } });
  return { deleted: true, id };
}

export default {
  STAGE_INTERVAL_DAYS,
  computeNextStageAndDate,
  listRevisions,
  getDueRevisions,
  createRevision,
  reviewRevision,
  deleteRevision,
};
