import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import {
  addISTDays,
  getISTDateString,
  isISTWeekend,
} from '../src/utils/istDate.util.js';
import queryCache from '../src/utils/queryCache.js';

const prisma = new PrismaClient();

function computeWeekdaySchedule(startDate, dayNumber) {
  let current = startDate;
  while (isISTWeekend(current)) {
    current = addISTDays(current, 1);
  }
  let remaining = Math.max(0, dayNumber - 1);
  while (remaining > 0) {
    current = addISTDays(current, 1);
    if (!isISTWeekend(current)) {
      remaining -= 1;
    }
  }
  return current;
}

async function main() {
  const todayIST = getISTDateString();
  console.log(`[Restart] Resetting all roadmaps back to Day 1 (IST ${todayIST})...`);

  const maxDayAgg = await prisma.roadmapDay.aggregate({
    _max: { dayNumber: true },
  });
  const maxDayNumber = maxDayAgg._max.dayNumber ?? 0;

  if (maxDayNumber === 0) {
    console.log('[Restart] No roadmap days found in database.');
    return;
  }

  await prisma.$transaction(
    async (tx) => {
      await tx.taskReassignment.deleteMany();

      await tx.roadmap.updateMany({
        data: { startDate: todayIST },
      });

      await tx.roadmapDay.updateMany({
        data: {
          isCompleted: false,
          completedAt: null,
          completedDate: null,
          postponedToDate: null,
        },
      });

      await tx.roadmapTask.updateMany({
        data: {
          isCompleted: false,
          completedAt: null,
          carryForwardCount: 0,
        },
      });

      for (let dayNum = 1; dayNum <= maxDayNumber; dayNum += 1) {
        const scheduledDate = computeWeekdaySchedule(todayIST, dayNum);
        await tx.roadmapTask.updateMany({
          where: { roadmapDay: { dayNumber: dayNum } },
          data: { scheduledDate },
        });
      }
    },
    { timeout: 60000 }
  );

  queryCache.clear();
  console.log(
    `[Restart] All roadmaps reset to Day 1 (Day 1 scheduled for ${computeWeekdaySchedule(todayIST, 1)}).`
  );
}

main()
  .catch((err) => {
    console.error('[Restart] Failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
