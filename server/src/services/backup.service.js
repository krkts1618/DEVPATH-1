import { z } from 'zod';
import prisma from '../config/prisma.js';
import { getISTClockNow } from '../utils/istDate.util.js';
import queryCache from '../utils/queryCache.js';

const recordArraySchema = z.array(z.record(z.any()));

export const backupImportSchema = z.object({
  version: z.literal('2.0'),
  exportedAtIST: z.string().optional(),
  data: z.object({
    appSettings: recordArraySchema,
    categories: recordArraySchema,
    roadmaps: recordArraySchema,
    roadmapPauseHistory: recordArraySchema.optional().default([]),
    modules: recordArraySchema,
    roadmapDays: recordArraySchema,
    roadmapTasks: recordArraySchema,
    taskReassignments: recordArraySchema,
    streakFreezes: recordArraySchema,
    personalTasks: recordArraySchema,
    plannedRestDays: recordArraySchema,
    topicAssessments: recordArraySchema,
    notes: recordArraySchema,
    noteTags: recordArraySchema,
    noteTagMappings: recordArraySchema,
    dsaProblems: recordArraySchema,
    dailyPotds: recordArraySchema,
    revisionSchedules: recordArraySchema,
    revisionSessions: recordArraySchema,
    projects: recordArraySchema,
    projectMilestones: recordArraySchema,
    projectTasks: recordArraySchema,
    projectResources: recordArraySchema,
    studySessions: recordArraySchema,
    reminderSchedules: recordArraySchema,
    vocabWords: recordArraySchema.optional(),
  }),
});

const DATE_FIELDS = new Set([
  'updatedAt',
  'createdAt',
  'pausedAt',
  'completedAt',
  'reviewedAt',
  'startedAt',
  'endedAt',
]);

function hydrateDates(records = []) {
  return records.map((item) => {
    const copy = { ...item };
    for (const key of Object.keys(copy)) {
      if (DATE_FIELDS.has(key) && typeof copy[key] === 'string' && copy[key]) {
        const parsed = new Date(copy[key]);
        if (!Number.isNaN(parsed.getTime())) {
          copy[key] = parsed;
        }
      }
    }
    return copy;
  });
}

async function insertChunked(modelDelegate, rows, chunkSize = 500) {
  if (!rows || rows.length === 0) return;
  const hydrated = hydrateDates(rows);
  for (let i = 0; i < hydrated.length; i += chunkSize) {
    const chunk = hydrated.slice(i, i + chunkSize);
    await modelDelegate.createMany({ data: chunk });
  }
}

/**
 * Exports all workspace tables in <= 2 concurrent DB queries per batch
 * to respect Neon serverless pool limits.
 */
export async function exportFullBackup() {
  const istNow = getISTClockNow();

  const [appSettings, categories] = await Promise.all([
    prisma.appSettings.findMany(),
    prisma.category.findMany({ orderBy: { sortOrder: 'asc' } }),
  ]);
  const [roadmaps, roadmapPauseHistory] = await Promise.all([
    prisma.roadmap.findMany({ orderBy: { sortOrder: 'asc' } }),
    prisma.roadmapPauseHistory.findMany({ orderBy: { createdAt: 'asc' } }),
  ]);
  const [modules, roadmapDays] = await Promise.all([
    prisma.module.findMany({ orderBy: { sortOrder: 'asc' } }),
    prisma.roadmapDay.findMany({ orderBy: { dayNumber: 'asc' } }),
  ]);
  const [roadmapTasks, taskReassignments] = await Promise.all([
    prisma.roadmapTask.findMany(),
    prisma.taskReassignment.findMany({ orderBy: { createdAt: 'asc' } }),
  ]);
  const [streakFreezes, personalTasks] = await Promise.all([
    prisma.streakFreeze.findMany({ orderBy: { freezeDate: 'asc' } }),
    prisma.personalTask.findMany({ orderBy: { scheduledDate: 'asc' } }),
  ]);
  const [plannedRestDays, topicAssessments] = await Promise.all([
    prisma.plannedRestDay.findMany({ orderBy: { restDate: 'asc' } }),
    prisma.topicAssessment.findMany({ orderBy: { createdAt: 'asc' } }),
  ]);
  const [notes, noteTags] = await Promise.all([
    prisma.note.findMany({ orderBy: { createdAt: 'asc' } }),
    prisma.noteTag.findMany({ orderBy: { name: 'asc' } }),
  ]);
  const [noteTagMappings, dsaProblems] = await Promise.all([
    prisma.noteTagMapping.findMany(),
    prisma.dsaProblem.findMany({ orderBy: { createdAt: 'asc' } }),
  ]);
  const [dailyPotds, revisionSchedules] = await Promise.all([
    prisma.dailyPotd.findMany({ orderBy: { istDate: 'asc' } }),
    prisma.revisionSchedule.findMany({ orderBy: { nextReviewDate: 'asc' } }),
  ]);
  const [revisionSessions, projects] = await Promise.all([
    prisma.revisionSession.findMany({ orderBy: { reviewedAt: 'asc' } }),
    prisma.project.findMany({ orderBy: { createdAt: 'asc' } }),
  ]);
  const [projectMilestones, projectTasks] = await Promise.all([
    prisma.projectMilestone.findMany({ orderBy: { sortOrder: 'asc' } }),
    prisma.projectTask.findMany({ orderBy: { sortOrder: 'asc' } }),
  ]);
  const [projectResources, studySessions] = await Promise.all([
    prisma.projectResource.findMany(),
    prisma.studySession.findMany({ orderBy: { startedAt: 'asc' } }),
  ]);
  const [reminderSchedules, vocabWords] = await Promise.all([
    prisma.reminderSchedule.findMany(),
    prisma.vocabWord.findMany({ orderBy: { word: 'asc' } }),
  ]);

  return {
    version: '2.0',
    exportedAtIST: `${istNow.dateString}T${istNow.timeString}:00+05:30`,
    data: {
      appSettings,
      categories,
      roadmaps,
      roadmapPauseHistory,
      modules,
      roadmapDays,
      roadmapTasks,
      taskReassignments,
      streakFreezes,
      personalTasks,
      plannedRestDays,
      topicAssessments,
      notes,
      noteTags,
      noteTagMappings,
      dsaProblems,
      dailyPotds,
      revisionSchedules,
      revisionSessions,
      projects,
      projectMilestones,
      projectTasks,
      projectResources,
      studySessions,
      reminderSchedules,
      vocabWords,
    },
  };
}

/**
 * Atomically wipes existing tables in reverse FK order and restores from backup JSON.
 */
export async function importFullBackup(backup) {
  const d = backup.data;

  await prisma.$transaction(
    async (tx) => {
      // 1. Delete children before parents
      await tx.noteAttachment.deleteMany();
      await tx.noteTagMapping.deleteMany();
      await tx.noteTag.deleteMany();
      await tx.note.deleteMany();
      await tx.revisionSession.deleteMany();
      await tx.revisionSchedule.deleteMany();
      await tx.dailyPotd.deleteMany();
      await tx.dsaProblem.deleteMany();
      await tx.projectResource.deleteMany();
      await tx.projectTask.deleteMany();
      await tx.projectMilestone.deleteMany();
      await tx.project.deleteMany();
      await tx.studySession.deleteMany();
      await tx.taskReassignment.deleteMany();
      await tx.roadmapTask.deleteMany();
      await tx.roadmapDay.deleteMany();
      await tx.module.deleteMany();
      await tx.roadmapPauseHistory.deleteMany();
      await tx.roadmap.deleteMany();
      await tx.category.deleteMany();
      await tx.streakFreeze.deleteMany();
      await tx.personalTask.deleteMany();
      await tx.plannedRestDay.deleteMany();
      await tx.topicAssessment.deleteMany();
      await tx.reminderSchedule.deleteMany();
      await tx.notificationItem.deleteMany();
      await tx.appSettings.deleteMany();
      if (Array.isArray(d.vocabWords)) {
        await tx.vocabWord.deleteMany();
      }

      // 2. Restore parents before children
      await insertChunked(tx.appSettings, d.appSettings);
      await insertChunked(tx.category, d.categories);
      await insertChunked(tx.roadmap, d.roadmaps);
      await insertChunked(tx.roadmapPauseHistory, d.roadmapPauseHistory);
      await insertChunked(tx.module, d.modules);
      await insertChunked(tx.roadmapDay, d.roadmapDays);
      await insertChunked(tx.roadmapTask, d.roadmapTasks);
      await insertChunked(tx.taskReassignment, d.taskReassignments);
      await insertChunked(tx.streakFreeze, d.streakFreezes);
      await insertChunked(tx.personalTask, d.personalTasks);
      await insertChunked(tx.plannedRestDay, d.plannedRestDays);
      await insertChunked(tx.topicAssessment, d.topicAssessments);
      await insertChunked(tx.project, d.projects);
      await insertChunked(tx.projectMilestone, d.projectMilestones);
      await insertChunked(tx.projectTask, d.projectTasks);
      await insertChunked(tx.projectResource, d.projectResources);
      await insertChunked(tx.note, d.notes);
      await insertChunked(tx.noteTag, d.noteTags);
      await insertChunked(tx.noteTagMapping, d.noteTagMappings);
      await insertChunked(tx.dsaProblem, d.dsaProblems);
      await insertChunked(tx.dailyPotd, d.dailyPotds);
      await insertChunked(tx.revisionSchedule, d.revisionSchedules);
      await insertChunked(tx.revisionSession, d.revisionSessions);
      await insertChunked(tx.studySession, d.studySessions);
      await insertChunked(tx.reminderSchedule, d.reminderSchedules);
      if (Array.isArray(d.vocabWords)) {
        await insertChunked(tx.vocabWord, d.vocabWords);
      }
    },
    { maxWait: 10000, timeout: 60000 }
  );

  queryCache.clear();

  return {
    restored: true,
    counts: {
      roadmaps: d.roadmaps.length,
      roadmapDays: d.roadmapDays.length,
      roadmapTasks: d.roadmapTasks.length,
      dsaProblems: d.dsaProblems.length,
      notes: d.notes.length,
      projects: d.projects.length,
      revisionSchedules: d.revisionSchedules.length,
    },
  };
}

export default {
  backupImportSchema,
  exportFullBackup,
  importFullBackup,
};
