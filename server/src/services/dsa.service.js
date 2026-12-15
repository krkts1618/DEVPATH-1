import prisma from '../config/prisma.js';
import { AppError } from '../middleware/error.middleware.js';
import { addISTDays, getISTDateString } from '../utils/istDate.util.js';

export async function listProblems({
  pattern,
  difficulty,
  platform,
  status,
  needsResolve,
  search,
} = {}) {
  const where = {};

  if (pattern) where.pattern = pattern;
  if (difficulty) where.difficulty = difficulty;
  if (platform) where.platform = platform;
  if (status) where.status = status;
  if (typeof needsResolve === 'boolean') where.needsResolve = needsResolve;
  if (search) {
    where.OR = [
      { title: { contains: search, mode: 'insensitive' } },
      { pattern: { contains: search, mode: 'insensitive' } },
      { notes: { contains: search, mode: 'insensitive' } },
      { approachNotes: { contains: search, mode: 'insensitive' } },
    ];
  }

  return prisma.dsaProblem.findMany({
    where,
    orderBy: [
      { lastPracticedDate: 'desc' },
      { createdAt: 'desc' },
      { title: 'asc' },
    ],
  });
}

export async function getDsaStats() {
  const rows = await prisma.$queryRaw`
    SELECT
      COUNT(*)::int AS "total",
      COUNT(*) FILTER (WHERE "status" = 'solved')::int AS "solved",
      COUNT(*) FILTER (WHERE "status" = 'unsolved')::int AS "unsolved",
      COUNT(*) FILTER (WHERE "masteryLevel" = 3)::int AS "mastered",
      COUNT(*) FILTER (WHERE "difficulty" = 'Easy')::int AS "easy",
      COUNT(*) FILTER (WHERE "difficulty" = 'Medium')::int AS "medium",
      COUNT(*) FILTER (WHERE "difficulty" = 'Hard')::int AS "hard",
      COUNT(*) FILTER (WHERE "needsResolve" = true OR "status" = 'needs_resolve')::int AS "needsResolve",
      COALESCE(
        (
          SELECT json_agg(
            json_build_object(
              'pattern', p."pattern",
              'total', p."total",
              'easy', p."easy",
              'medium', p."medium",
              'hard', p."hard",
              'needsResolve', p."needsResolve"
            )
            ORDER BY p."total" DESC, p."pattern" ASC
          )
          FROM (
            SELECT
              "pattern",
              COUNT(*)::int AS "total",
              COUNT(*) FILTER (WHERE "difficulty" = 'Easy')::int AS "easy",
              COUNT(*) FILTER (WHERE "difficulty" = 'Medium')::int AS "medium",
              COUNT(*) FILTER (WHERE "difficulty" = 'Hard')::int AS "hard",
              COUNT(*) FILTER (WHERE "needsResolve" = true OR "status" = 'needs_resolve')::int AS "needsResolve"
            FROM "DsaProblem"
            GROUP BY "pattern"
          ) p
        ),
        '[]'::json
      ) AS "byPattern"
    FROM "DsaProblem"
  `;

  return (
    rows[0] ?? {
      total: 0,
      solved: 0,
      unsolved: 0,
      mastered: 0,
      easy: 0,
      medium: 0,
      hard: 0,
      needsResolve: 0,
      byPattern: [],
    }
  );
}

export async function createProblem(data) {
  const istDate = getISTDateString();
  const status = data.status || 'unsolved';
  const isSolved = status === 'solved';

  return prisma.$transaction(async (tx) => {
    const problem = await tx.dsaProblem.create({
      data: {
        title: data.title,
        platform: data.platform,
        problemUrl: data.problemUrl ?? null,
        difficulty: data.difficulty,
        pattern: data.pattern,
        status,
        language: data.language || 'Java',
        solutionCode: data.solutionCode ?? null,
        approachNotes: data.approachNotes ?? null,
        masteryLevel: data.masteryLevel ?? (isSolved ? 3 : 0),
        lastPracticedDate: isSolved ? data.solvedAt || istDate : null,
        solveCount: isSolved ? 1 : 0,
        timeComplexity: data.timeComplexity ?? null,
        spaceComplexity: data.spaceComplexity ?? null,
        notes: data.notes ?? null,
        needsResolve: data.needsResolve ?? status === 'needs_resolve',
        solvedAt: isSolved ? data.solvedAt || istDate : null,
      },
    });

    if (problem.needsResolve) {
      await tx.revisionSchedule.create({
        data: {
          topicTitle: `DSA: ${problem.title} (${problem.pattern})`,
          sourceType: 'dsa',
          sourceId: problem.id,
          frontText: `${problem.platform} • ${problem.difficulty} • ${problem.pattern}\n${problem.problemUrl || ''}`.trim(),
          backText: problem.notes || `Time: ${problem.timeComplexity || 'N/A'}, Space: ${problem.spaceComplexity || 'N/A'}`,
          stage: 1,
          nextReviewDate: addISTDays(istDate, 1),
        },
      });
    }

    return problem;
  });
}

export async function updateProblem(id, data) {
  const existing = await prisma.dsaProblem.findUnique({ where: { id } });
  if (!existing) {
    throw new AppError('DSA problem not found.', 404, 'NOT_FOUND');
  }

  return prisma.dsaProblem.update({
    where: { id },
    data,
  });
}

export async function deleteProblem(id) {
  const existing = await prisma.dsaProblem.findUnique({ where: { id } });
  if (!existing) {
    throw new AppError('DSA problem not found.', 404, 'NOT_FOUND');
  }
  await prisma.dsaProblem.delete({ where: { id } });
  return { deleted: true, id };
}

export default {
  listProblems,
  getDsaStats,
  createProblem,
  updateProblem,
  deleteProblem,
};
