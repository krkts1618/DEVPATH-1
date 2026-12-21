import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';
import {
  addISTDays,
  getISTDateString,
  isISTWeekend,
} from '../src/utils/istDate.util.js';
import queryCache from '../src/utils/queryCache.js';

const prisma = new PrismaClient();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SYLLABI_DIR = path.join(__dirname, 'syllabi');

function slugify(input) {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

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

function splitThreeDurations(totalMinutes) {
  const total = Math.max(15, Number(totalMinutes) || 45);
  const m1 = Math.max(10, Math.round((total * 0.45) / 5) * 5);
  const m2 = Math.max(5, Math.round((total * 0.35) / 5) * 5);
  const m3 = Math.max(5, total - m1 - m2);
  return [m1, m2, m3];
}

function normalizeDayToThreeCheckups(day, fallbackMinutes) {
  const existingTasks = Array.isArray(day.tasks) ? day.tasks : [];

  if (
    existingTasks.length === 3 &&
    existingTasks.every((t) => t.description && t.estimatedMinutes)
  ) {
    return existingTasks.map((t) => ({
      title: t.title,
      description: t.description,
      taskType: t.taskType ?? 'study',
      estimatedMinutes: t.estimatedMinutes,
    }));
  }

  const totalMinutes = day.estimatedMinutes ?? fallbackMinutes ?? 45;
  const [m1, m2, m3] = splitThreeDurations(totalMinutes);

  const firstRaw = (existingTasks[0]?.title || day.title).replace(/^Study:\s*/i, '').trim();
  const secondRaw = (existingTasks[1]?.title || existingTasks[0]?.title || day.title).trim();
  const isBuildFocus =
    existingTasks.some((t) => t.taskType === 'project' || t.taskType === 'code') ||
    /\b(build|implement|create|design|containerize|write|develop)\b/i.test(secondRaw);

  const row1Title = isBuildFocus
    ? `Build & structure: ${day.title}`
    : `Understand core concepts: ${day.title}`;
  const row1Desc = `Cover and map out: ${firstRaw}.`;

  const shortPracticeTitle =
    secondRaw.length > 90 ? `${secondRaw.slice(0, 87).trim()}...` : secondRaw;
  const row2Title =
    existingTasks.length >= 2
      ? shortPracticeTitle
      : `Hands-on practice: ${day.title}`;
  const row2Desc = secondRaw;

  const row3Title = `Verify edge cases, recall & notes: ${day.title}`;
  const row3Desc = `Test boundary cases, review trade-offs, and summarize key takeaways for ${day.title}.`;

  return [
    {
      title: row1Title,
      description: row1Desc,
      taskType: isBuildFocus ? 'code' : 'study',
      estimatedMinutes: m1,
    },
    {
      title: row2Title,
      description: row2Desc,
      taskType: 'practice',
      estimatedMinutes: m2,
    },
    {
      title: row3Title,
      description: row3Desc,
      taskType: 'learn',
      estimatedMinutes: m3,
    },
  ];
}

async function importSyllabusFile(filePath, startDate, forceRefresh) {
  const raw = await fs.readFile(filePath, 'utf8');
  const syllabus = JSON.parse(raw);

  const existing = await prisma.roadmap.findFirst({
    where: { title: syllabus.title },
    include: {
      _count: { select: { days: true, tasks: true } },
      tasks: {
        select: { isCompleted: true, description: true },
      },
    },
  });

  if (existing && existing._count.days > 0) {
    const hasMissingDescriptions = existing.tasks.some((t) => !t.description);
    const hasCompletedTasks = existing.tasks.some((t) => t.isCompleted);

    if (!forceRefresh && !hasMissingDescriptions) {
      console.log(
        `[Import] "${syllabus.title}" already up to date (${existing._count.days} days, ${existing._count.tasks} checkups). Skipping.`
      );
      return;
    }

    if (!forceRefresh && hasCompletedTasks) {
      console.log(
        `[Import] "${syllabus.title}" has completed tasks; pass --force to replace. Skipping.`
      );
      return;
    }

    await prisma.roadmap.delete({ where: { id: existing.id } });
    console.log(`[Import] Refreshing "${syllabus.title}" with 3-row checkup format...`);
  } else if (existing && existing._count.days === 0) {
    await prisma.roadmap.delete({ where: { id: existing.id } });
  }

  const categorySlug = slugify(syllabus.categoryName);
  let category = await prisma.category.findFirst({
    where: {
      OR: [{ name: syllabus.categoryName }, { slug: categorySlug }],
    },
  });

  if (!category) {
    const maxCatSort = await prisma.category.aggregate({ _max: { sortOrder: true } });
    category = await prisma.category.create({
      data: {
        name: syllabus.categoryName,
        slug: categorySlug,
        sortOrder: (maxCatSort._max.sortOrder ?? 0) + 1,
      },
    });
  }

  const maxSort = await prisma.roadmap.aggregate({ _max: { sortOrder: true } });
  const roadmapId = crypto.randomUUID();

  const modulesData = [];
  const daysData = [];
  const tasksData = [];

  for (let modIdx = 0; modIdx < syllabus.modules.length; modIdx += 1) {
    const mod = syllabus.modules[modIdx];
    const moduleId = crypto.randomUUID();
    modulesData.push({
      id: moduleId,
      roadmapId,
      title: mod.title,
      sortOrder: modIdx + 1,
    });

    for (const day of mod.days) {
      const dayId = crypto.randomUUID();
      daysData.push({
        id: dayId,
        roadmapId,
        moduleId,
        dayNumber: day.dayNumber,
        title: day.title,
        estimatedMinutes: day.estimatedMinutes ?? syllabus.dailyTargetMinutes ?? 45,
      });

      const scheduledDate = computeWeekdaySchedule(startDate, day.dayNumber);
      const checkups = normalizeDayToThreeCheckups(day, syllabus.dailyTargetMinutes);

      for (const task of checkups) {
        tasksData.push({
          id: crypto.randomUUID(),
          roadmapId,
          roadmapDayId: dayId,
          title: task.title,
          description: task.description,
          taskType: task.taskType,
          estimatedMinutes: task.estimatedMinutes,
          scheduledDate,
        });
      }
    }
  }

  await prisma.$transaction(async (tx) => {
    await tx.roadmap.create({
      data: {
        id: roadmapId,
        categoryId: category.id,
        title: syllabus.title,
        description: syllabus.description ?? null,
        durationDays: syllabus.durationDays,
        dailyTargetMinutes: syllabus.dailyTargetMinutes,
        status: syllabus.status ?? 'active',
        startDate,
        sortOrder: (maxSort._max.sortOrder ?? 0) + 1,
      },
    });

    await tx.module.createMany({ data: modulesData });
    await tx.roadmapDay.createMany({ data: daysData });
    await tx.roadmapTask.createMany({ data: tasksData });
  });

  console.log(
    `[Import] Imported "${syllabus.title}" (${modulesData.length} modules, ${daysData.length} days, ${tasksData.length} checkup rows).`
  );
}

async function main() {
  const startDate = getISTDateString();
  const forceRefresh = process.argv.includes('--force');
  const files = [
    'advanced-mern-stack.json',
    'spring-boot-react-70.json',
    'mern-revision-56.json',
    'data-engineering-90.json',
    'operating-systems-35.json',
    'dbms-35.json',
    'computer-networks-35.json',
    'cs-integrated-revision-7.json',
    'git-github-docker-28.json',
    'aptitude-logical-reasoning-84.json',
    'devops-56.json',
  ];

  console.log(
    `[Import] Importing user roadmaps with 3-row checkups (IST ${startDate}, force=${forceRefresh})...`
  );
  for (const fileName of files) {
    await importSyllabusFile(path.join(SYLLABI_DIR, fileName), startDate, forceRefresh);
  }
  queryCache.clear();
  console.log('[Import] Done.');
}

main()
  .catch((err) => {
    console.error('[Import] Failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
