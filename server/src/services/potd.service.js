import prisma from '../config/prisma.js';
import { AppError } from '../middleware/error.middleware.js';
import { addISTDays, getISTDateString } from '../utils/istDate.util.js';
import queryCache, { CACHE_PREFIXES } from '../utils/queryCache.js';

const RATING_CONFIG = {
  mastered: {
    masteryLevel: 3,
    status: 'solved',
    needsResolve: false,
    reviewDays: 14,
    stage: 4,
  },
  needed_hint: {
    masteryLevel: 2,
    status: 'solved',
    needsResolve: false,
    reviewDays: 7,
    stage: 3,
  },
  struggled: {
    masteryLevel: 1,
    status: 'needs_resolve',
    needsResolve: true,
    reviewDays: 3,
    stage: 2,
  },
};

function invalidatePotdCaches() {
  queryCache.invalidatePrefixes([
    CACHE_PREFIXES.DSA,
    CACHE_PREFIXES.WORKSPACE,
    CACHE_PREFIXES.REVISIONS,
    CACHE_PREFIXES.ANALYTICS,
  ]);
}

function formatPotdSummary(potd) {
  if (!potd) return null;
  return {
    potdId: potd.id,
    istDate: potd.istDate,
    isCompleted: potd.isCompleted,
    completedAt: potd.completedAt,
    sourceReason: potd.sourceReason,
    problem: potd.problem,
  };
}

function pickRandom(arr) {
  if (!arr || arr.length === 0) return null;
  return arr[Math.floor(Math.random() * arr.length)];
}

function pickDeterministic(arr, seedStr = '') {
  if (!arr || arr.length === 0) return null;
  let hash = 0;
  for (let i = 0; i < seedStr.length; i += 1) {
    hash = (hash * 31 + seedStr.charCodeAt(i)) >>> 0;
  }
  return arr[hash % arr.length];
}

/**
 * Strictly find-or-create DailyPotd for istDate:
 * 1. Always return the existing DailyPotd row for istDate if present.
 * 2. Only when missing for istDate:
 *    a. Carry forward the most recent incomplete DailyPotd (< istDate).
 *    b. Pick a due RevisionSchedule item (sourceType = 'dsa') deterministically.
 *    c. Pick a deterministic unsolved problem from the weakest pattern(s).
 *    d. Persist via create + P2002 catch/re-read so concurrent loads never swap it.
 */
export async function getOrCreateTodayPotd(istDate = getISTDateString()) {
  const existing = await prisma.dailyPotd.findUnique({
    where: { istDate },
    include: { problem: true },
  });

  if (existing) {
    return formatPotdSummary(existing);
  }

  // 1. Check most recent previous DailyPotd for incomplete carry-forward
  const prevPotd = await prisma.dailyPotd.findFirst({
    where: { istDate: { lt: istDate } },
    orderBy: { istDate: 'desc' },
    include: { problem: true },
  });

  let chosenProblemId = null;
  let sourceReason = 'weakest_pattern';

  if (prevPotd && !prevPotd.isCompleted && prevPotd.problem) {
    chosenProblemId = prevPotd.problemId;
    sourceReason = 'carry_forward';
  }

  // 2. Check due DSA spaced-repetition items
  if (!chosenProblemId) {
    const dueRevisions = await prisma.revisionSchedule.findMany({
      where: {
        sourceType: 'dsa',
        nextReviewDate: { lte: istDate },
        sourceId: { not: null },
      },
      orderBy: [{ nextReviewDate: 'asc' }, { id: 'asc' }],
      take: 10,
    });

    if (dueRevisions.length > 0) {
      const candidateIds = dueRevisions.map((r) => r.sourceId).filter(Boolean);
      const validDueProblems = await prisma.dsaProblem.findMany({
        where: { id: { in: candidateIds } },
        select: { id: true },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      });
      if (validDueProblems.length > 0) {
        chosenProblemId = pickDeterministic(validDueProblems, istDate).id;
        sourceReason = 'spaced_revision';
      }
    }
  }

  // 3. Pick deterministically from unsolved problems in the lowest-mastery pattern(s)
  if (!chosenProblemId) {
    const matrix = await getPatternMatrix(istDate);
    const unsolvedPatterns = matrix.filter((row) => row.unsolvedCount > 0);

    if (unsolvedPatterns.length > 0) {
      const minMastery = Math.min(...unsolvedPatterns.map((p) => p.masteryPercent));
      const weakestPatterns = unsolvedPatterns
        .filter((p) => p.masteryPercent <= minMastery + 10)
        .map((p) => p.pattern);

      const candidates = await prisma.dsaProblem.findMany({
        where: {
          status: 'unsolved',
          pattern: { in: weakestPatterns },
        },
        select: { id: true },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      });

      if (candidates.length > 0) {
        chosenProblemId = pickDeterministic(candidates, istDate).id;
        sourceReason = 'weakest_pattern';
      }
    }
  }

  // Fallback: pick deterministically from the bank
  if (!chosenProblemId) {
    const fallbackCandidates = await prisma.dsaProblem.findMany({
      select: { id: true },
      orderBy: [{ solveCount: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      take: 50,
    });
    if (fallbackCandidates.length > 0) {
      chosenProblemId = pickDeterministic(fallbackCandidates, istDate).id;
      sourceReason = 'weakest_pattern';
    }
  }

  if (!chosenProblemId) {
    return null;
  }

  try {
    const created = await prisma.dailyPotd.create({
      data: {
        istDate,
        problemId: chosenProblemId,
        sourceReason,
        isCompleted: false,
      },
      include: { problem: true },
    });

    invalidatePotdCaches();
    return formatPotdSummary(created);
  } catch (err) {
    if (err?.code === 'P2002') {
      const raceWinner = await prisma.dailyPotd.findUnique({
        where: { istDate },
        include: { problem: true },
      });
      if (raceWinner) {
        return formatPotdSummary(raceWinner);
      }
    }
    throw err;
  }
}

export const getOrAssignTodayPotd = getOrCreateTodayPotd;

async function applySolutionAndScheduleRevision(tx, problem, payload, istDate) {
  const cfg = RATING_CONFIG[payload.confidenceRating] ?? RATING_CONFIG.needed_hint;
  const nextReviewDate = addISTDays(istDate, cfg.reviewDays);

  const updatedProblem = await tx.dsaProblem.update({
    where: { id: problem.id },
    data: {
      status: cfg.status,
      needsResolve: cfg.needsResolve,
      masteryLevel: cfg.masteryLevel,
      language: payload.language || problem.language || 'Java',
      solutionCode: payload.solutionCode ?? problem.solutionCode,
      approachNotes: payload.approachNotes ?? problem.approachNotes,
      notes: payload.approachNotes ?? problem.notes,
      timeComplexity: payload.timeComplexity ?? problem.timeComplexity,
      spaceComplexity: payload.spaceComplexity ?? problem.spaceComplexity,
      lastPracticedDate: istDate,
      solvedAt: istDate,
      solveCount: { increment: 1 },
    },
  });

  const existingRev = await tx.revisionSchedule.findFirst({
    where: { sourceType: 'dsa', sourceId: problem.id },
  });

  const frontText = `${updatedProblem.platform} • ${updatedProblem.difficulty} • ${updatedProblem.pattern}\n${updatedProblem.problemUrl || ''}`.trim();
  const backText =
    updatedProblem.approachNotes ||
    `Time: ${updatedProblem.timeComplexity || 'N/A'} | Space: ${updatedProblem.spaceComplexity || 'N/A'}`;

  const revision = existingRev
    ? await tx.revisionSchedule.update({
        where: { id: existingRev.id },
        data: {
          topicTitle: `DSA: ${updatedProblem.title} (${updatedProblem.pattern})`,
          frontText,
          backText,
          stage: cfg.stage,
          nextReviewDate,
          lastRating:
            payload.confidenceRating === 'struggled'
              ? 'hard'
              : payload.confidenceRating === 'needed_hint'
                ? 'good'
                : 'easy',
        },
      })
    : await tx.revisionSchedule.create({
        data: {
          topicTitle: `DSA: ${updatedProblem.title} (${updatedProblem.pattern})`,
          sourceType: 'dsa',
          sourceId: problem.id,
          frontText,
          backText,
          stage: cfg.stage,
          nextReviewDate,
        },
      });

  return { problem: updatedProblem, revision };
}

export async function submitPotdSolution(potdId, payload) {
  const istDate = getISTDateString();

  const result = await prisma.$transaction(async (tx) => {
    const potd = await tx.dailyPotd.findUnique({
      where: { id: potdId },
      include: { problem: true },
    });

    if (!potd) {
      throw new AppError('Daily POTD record not found.', 404, 'NOT_FOUND');
    }

    const { problem, revision } = await applySolutionAndScheduleRevision(
      tx,
      potd.problem,
      payload,
      istDate
    );

    const updatedPotd = await tx.dailyPotd.update({
      where: { id: potdId },
      data: {
        isCompleted: true,
        completedAt: new Date(),
      },
      include: { problem: true },
    });

    return {
      potd: formatPotdSummary(updatedPotd),
      problem,
      revision,
    };
  });

  invalidatePotdCaches();
  return result;
}

export async function solveProblemDirect(problemId, payload) {
  const istDate = getISTDateString();

  const result = await prisma.$transaction(async (tx) => {
    const existing = await tx.dsaProblem.findUnique({ where: { id: problemId } });
    if (!existing) {
      throw new AppError('DSA problem not found.', 404, 'NOT_FOUND');
    }

    const { problem, revision } = await applySolutionAndScheduleRevision(
      tx,
      existing,
      payload,
      istDate
    );

    const todayPotd = await tx.dailyPotd.findUnique({ where: { istDate } });
    let updatedPotd = null;
    if (todayPotd && todayPotd.problemId === problemId) {
      updatedPotd = await tx.dailyPotd.update({
        where: { id: todayPotd.id },
        data: { isCompleted: true, completedAt: new Date() },
        include: { problem: true },
      });
    }

    return {
      problem,
      revision,
      potd: updatedPotd ? formatPotdSummary(updatedPotd) : null,
    };
  });

  invalidatePotdCaches();
  return result;
}

export async function setManualPotd({ problemId, pattern, randomNew } = {}) {
  const istDate = getISTDateString();
  let targetProblemId = problemId;

  if (!targetProblemId && pattern) {
    const candidates = await prisma.dsaProblem.findMany({
      where: {
        pattern,
        status: { not: 'solved' },
      },
      select: { id: true },
    });
    const pool =
      candidates.length > 0
        ? candidates
        : await prisma.dsaProblem.findMany({
            where: { pattern },
            select: { id: true },
          });
    if (pool.length === 0) {
      throw new AppError(`No problems found for pattern "${pattern}".`, 404, 'NOT_FOUND');
    }
    targetProblemId = pickRandom(pool).id;
  }

  if (!targetProblemId && randomNew) {
    const current = await prisma.dailyPotd.findUnique({ where: { istDate } });
    const candidates = await prisma.dsaProblem.findMany({
      where: {
        status: 'unsolved',
        ...(current ? { id: { not: current.problemId } } : {}),
      },
      select: { id: true },
    });
    const pool =
      candidates.length > 0
        ? candidates
        : await prisma.dsaProblem.findMany({ select: { id: true }, take: 50 });
    if (pool.length === 0) {
      throw new AppError('No problems available in DSA Vault.', 404, 'NOT_FOUND');
    }
    targetProblemId = pickRandom(pool).id;
  }

  if (!targetProblemId) {
    throw new AppError('Provide problemId, pattern, or randomNew.', 400, 'BAD_REQUEST');
  }

  const problemExists = await prisma.dsaProblem.findUnique({
    where: { id: targetProblemId },
  });
  if (!problemExists) {
    throw new AppError('Target DSA problem not found.', 404, 'NOT_FOUND');
  }

  const potd = await prisma.dailyPotd.upsert({
    where: { istDate },
    update: {
      problemId: targetProblemId,
      sourceReason: 'manual_pick',
      isCompleted: false,
      completedAt: null,
    },
    create: {
      istDate,
      problemId: targetProblemId,
      sourceReason: 'manual_pick',
      isCompleted: false,
    },
    include: { problem: true },
  });

  invalidatePotdCaches();
  return formatPotdSummary(potd);
}

/**
 * Single aggregated SQL query grouping DsaProblem by pattern.
 */
export async function getPatternMatrix(istDate = getISTDateString()) {
  const staleThreshold = addISTDays(istDate, -10);

  const rows = await prisma.$queryRaw`
    SELECT
      p."pattern",
      COUNT(*)::int AS "totalProblems",
      COUNT(*) FILTER (WHERE p."masteryLevel" = 3)::int AS "masteredCount",
      COUNT(*) FILTER (WHERE p."status" = 'needs_resolve' OR p."needsResolve" = true)::int AS "needsResolveCount",
      COUNT(*) FILTER (WHERE p."status" = 'unsolved')::int AS "unsolvedCount",
      COUNT(*) FILTER (WHERE p."status" = 'solved')::int AS "solvedCount",
      COUNT(*) FILTER (WHERE p."difficulty" = 'Easy')::int AS "easyCount",
      COUNT(*) FILTER (WHERE p."difficulty" = 'Medium')::int AS "mediumCount",
      COUNT(*) FILTER (WHERE p."difficulty" = 'Hard')::int AS "hardCount",
      CASE
        WHEN COUNT(*) > 0 THEN ROUND(
          (SUM(p."masteryLevel")::numeric / (COUNT(*) * 3.0)) * 100,
          1
        )::float
        ELSE 0
      END AS "masteryPercent",
      MAX(p."lastPracticedDate") AS "lastPracticedDate",
      CASE
        WHEN MAX(p."lastPracticedDate") IS NOT NULL
          AND MAX(p."lastPracticedDate") < ${staleThreshold}
        THEN true
        ELSE false
      END AS "isStale"
    FROM "DsaProblem" p
    GROUP BY p."pattern"
    ORDER BY "masteryPercent" ASC, "totalProblems" DESC, p."pattern" ASC
  `;

  return rows;
}

function cleanProblemUrl(url) {
  if (!url || typeof url !== 'string') return null;
  let cleaned = url.trim();
  const googleSearchPrefix = 'https://www.google.com/search?q=';
  if (cleaned.startsWith(googleSearchPrefix)) {
    cleaned = decodeURIComponent(cleaned.slice(googleSearchPrefix.length));
  }
  return cleaned || null;
}

function normalizePlatform(rawPlatform = '') {
  const p = rawPlatform.trim().toLowerCase();
  if (p === 'gfg' || p === 'geeksforgeeks') return 'GeeksforGeeks';
  if (p === 'leetcode' || p === 'lc') return 'LeetCode';
  if (p === 'codeforces' || p === 'cf') return 'Codeforces';
  if (p === 'codechef' || p === 'cc') return 'CodeChef';
  if (p === 'atcoder' || p === 'ac') return 'AtCoder';
  return rawPlatform.trim() || 'LeetCode';
}

function normalizeDifficulty(rawDiff = '') {
  const d = rawDiff.trim().toLowerCase();
  if (d.includes('easy')) return 'Easy';
  if (d.includes('hard')) return 'Hard';
  if (d.includes('medium')) return 'Medium';
  const num = parseInt(d, 10);
  if (!Number.isNaN(num)) {
    if (num <= 1200) return 'Easy';
    if (num >= 1700) return 'Hard';
    return 'Medium';
  }
  return 'Medium';
}

export async function bulkImportProblems({ problems = [], rawText = '' }) {
  const parsed = [...problems];

  if (rawText && rawText.trim()) {
    const lines = rawText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    for (const line of lines) {
      const parts = line.split('|').map((p) => p.trim());
      if (parts.length < 2) continue;
      parsed.push({
        title: parts[0],
        platform: parts[1] || 'LeetCode',
        difficulty: parts[2] || 'Medium',
        pattern: parts[3] || 'General',
        problemUrl: parts[4] || null,
      });
    }
  }

  if (parsed.length === 0) {
    throw new AppError('No valid problems provided to import.', 400, 'BAD_REQUEST');
  }

  const existing = await prisma.dsaProblem.findMany({
    select: { title: true, platform: true },
  });
  const existingKeys = new Set(
    existing.map((e) => `${e.title.toLowerCase()}::${e.platform.toLowerCase()}`)
  );

  const toInsert = [];
  for (const item of parsed) {
    const title = (item.title || '').trim();
    if (!title) continue;
    const platform = normalizePlatform(item.platform);
    const key = `${title.toLowerCase()}::${platform.toLowerCase()}`;
    if (existingKeys.has(key)) continue;
    existingKeys.add(key);

    toInsert.push({
      title,
      platform,
      problemUrl: cleanProblemUrl(item.problemUrl),
      difficulty: normalizeDifficulty(item.difficulty),
      pattern: (item.pattern || 'General').trim(),
      status: item.status || 'unsolved',
      masteryLevel: item.masteryLevel ?? 0,
      needsResolve: Boolean(item.needsResolve),
      solvedAt: item.solvedAt || null,
      approachNotes: item.approachNotes || null,
    });
  }

  if (toInsert.length > 0) {
    await prisma.dsaProblem.createMany({ data: toInsert });
  }

  invalidatePotdCaches();

  return {
    insertedCount: toInsert.length,
    skippedDuplicates: parsed.length - toInsert.length,
  };
}

export default {
  getOrCreateTodayPotd,
  getOrAssignTodayPotd,
  submitPotdSolution,
  solveProblemDirect,
  setManualPotd,
  getPatternMatrix,
  bulkImportProblems,
};
