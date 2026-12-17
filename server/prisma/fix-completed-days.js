import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { getISTDateString } from '../src/utils/istDate.util.js';
import queryCache from '../src/utils/queryCache.js';

const prisma = new PrismaClient();
const FALLBACK_COMPLETED_DATE = '2026-12-16';
const FALLBACK_COMPLETED_AT = new Date('2026-12-16T18:00:00.000+05:30');

function getLatestCompletedAt(tasks = []) {
  let latest = null;
  for (const task of tasks) {
    if (!task.completedAt) continue;
    const ts = new Date(task.completedAt);
    if (!Number.isNaN(ts.getTime()) && (!latest || ts > latest)) {
      latest = ts;
    }
  }
  return latest;
}

async function main() {
  const todayIST = getISTDateString();
  console.log(`[FixCompletedDays] Scanning RoadmapDays for mismatched completion state (IST ${todayIST})...`);

  const incompleteDays = await prisma.roadmapDay.findMany({
    where: {
      isCompleted: false,
      tasks: { some: {} },
    },
    include: {
      roadmap: { select: { id: true, title: true } },
      tasks: { select: { id: true, isCompleted: true, completedAt: true } },
    },
    orderBy: [{ roadmapId: 'asc' }, { dayNumber: 'asc' }],
  });

  const daysToFix = incompleteDays.filter(
    (day) => day.tasks.length > 0 && day.tasks.every((t) => t.isCompleted)
  );

  const completedMissingDate = await prisma.roadmapDay.findMany({
    where: {
      isCompleted: true,
      completedDate: null,
    },
    include: {
      roadmap: { select: { id: true, title: true } },
      tasks: { select: { id: true, completedAt: true } },
    },
    orderBy: [{ roadmapId: 'asc' }, { dayNumber: 'asc' }],
  });

  if (daysToFix.length === 0 && completedMissingDate.length === 0) {
    console.log('[FixCompletedDays] No mismatched RoadmapDay records found. Everything is in sync.');
  } else {
    await prisma.$transaction(
      async (tx) => {
        for (const day of daysToFix) {
          const latestAt = getLatestCompletedAt(day.tasks);
          const completedDate = latestAt
            ? getISTDateString(latestAt)
            : FALLBACK_COMPLETED_DATE;
          const completedAt = latestAt ?? FALLBACK_COMPLETED_AT;

          await tx.roadmapDay.update({
            where: { id: day.id },
            data: {
              isCompleted: true,
              completedAt,
              completedDate,
            },
          });

          console.log(
            `[FixCompletedDays] Marked complete: "${day.roadmap.title}" Day ${day.dayNumber} ("${day.title}") -> isCompleted=true, completedDate=${completedDate}`
          );
        }

        for (const day of completedMissingDate) {
          const latestAt = day.completedAt || getLatestCompletedAt(day.tasks);
          const completedDate = latestAt
            ? getISTDateString(latestAt)
            : FALLBACK_COMPLETED_DATE;
          const completedAt = latestAt ?? FALLBACK_COMPLETED_AT;

          await tx.roadmapDay.update({
            where: { id: day.id },
            data: {
              completedAt,
              completedDate,
            },
          });

          console.log(
            `[FixCompletedDays] Backfilled completedDate: "${day.roadmap.title}" Day ${day.dayNumber} -> completedDate=${completedDate}`
          );
        }
      },
      { timeout: 60000 }
    );
  }

  queryCache.clear();

  const activeRoadmaps = await prisma.roadmap.findMany({
    where: { status: 'active' },
    include: {
      days: {
        orderBy: { dayNumber: 'asc' },
        select: { dayNumber: true, title: true, isCompleted: true, completedDate: true },
      },
    },
    orderBy: [{ sortOrder: 'asc' }, { title: 'asc' }],
  });

  console.log('\n[FixCompletedDays] Active Roadmap Summary:');
  for (const rm of activeRoadmaps) {
    const totalDays = rm.days.length;
    const completedDays = rm.days.filter((d) => d.isCompleted).length;
    const pct = totalDays > 0 ? ((completedDays / totalDays) * 100).toFixed(1) : '0.0';
    const nextDay = rm.days.find((d) => !d.isCompleted);
    console.log(
      ` - ${rm.title}: ${completedDays}/${totalDays} (${pct}%) | Next unlocked day: ${
        nextDay ? `Day ${nextDay.dayNumber} (${nextDay.title})` : 'All completed'
      }`
    );
  }
}

main()
  .catch((err) => {
    console.error('[FixCompletedDays] Failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
