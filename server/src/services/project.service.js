import prisma from '../config/prisma.js';
import { AppError } from '../middleware/error.middleware.js';
import queryCache, { CACHE_PREFIXES } from '../utils/queryCache.js';

const TEMPLATES = {
  blank: {
    defaultStack: [],
    milestones: [],
  },
  fullstack_web: {
    defaultStack: ['React', 'Node.js', 'Express', 'PostgreSQL', 'Docker'],
    milestones: [
      {
        title: '1. System Requirements & DB Schema',
        tasks: [
          { title: 'Define core user flows, API contracts, and entity boundaries', estimatedMinutes: 45 },
          { title: 'Design normalized PostgreSQL / Prisma schema with composite indexes', estimatedMinutes: 60 },
          { title: 'Create database seed script and verify environment configs', estimatedMinutes: 35 },
        ],
      },
      {
        title: '2. Backend API & Auth/RBAC',
        tasks: [
          { title: 'Implement layered routes, Zod request validation, and global error handler', estimatedMinutes: 60 },
          { title: 'Build authentication, session/JWT handling, and role-based guards', estimatedMinutes: 75 },
          { title: 'Write pagination, filtering, and query optimization tests', estimatedMinutes: 50 },
        ],
      },
      {
        title: '3. Frontend UI & State Integration',
        tasks: [
          { title: 'Scaffold responsive layout, routing, and reusable UI primitives', estimatedMinutes: 60 },
          { title: 'Integrate API client with optimistic updates, error states, and caching', estimatedMinutes: 75 },
          { title: 'Implement accessible forms, empty states, and keyboard shortcuts', estimatedMinutes: 45 },
        ],
      },
      {
        title: '4. Testing, Docker & Cloud Deployment',
        tasks: [
          { title: 'Add integration tests for critical API paths and UI flows', estimatedMinutes: 60 },
          { title: 'Write multi-stage Dockerfiles and docker-compose local stack', estimatedMinutes: 50 },
          { title: 'Deploy live preview, run health checks, and document architecture in README', estimatedMinutes: 60 },
        ],
      },
    ],
  },
  backend_api: {
    defaultStack: ['Node.js', 'Express', 'PostgreSQL', 'Redis', 'Docker'],
    milestones: [
      {
        title: '1. Data Modeling & Migrations',
        tasks: [
          { title: 'Model domain entities, foreign-key cascades, and unique constraints', estimatedMinutes: 50 },
          { title: 'Configure migrations, connection pooling, and repeatable seed scripts', estimatedMinutes: 45 },
          { title: 'Verify slow-query index coverage with EXPLAIN ANALYZE', estimatedMinutes: 40 },
        ],
      },
      {
        title: '2. Core REST Endpoints & Validation',
        tasks: [
          { title: 'Implement CRUD controllers and service-layer transaction boundaries', estimatedMinutes: 60 },
          { title: 'Enforce strict Zod input schemas, sanitization, and pagination cursors', estimatedMinutes: 50 },
          { title: 'Add centralized error codes and structured request logging', estimatedMinutes: 40 },
        ],
      },
      {
        title: '3. Caching, Rate Limiting & Security',
        tasks: [
          { title: 'Add read-through caching with deterministic mutation invalidation', estimatedMinutes: 55 },
          { title: 'Configure Helmet, CORS allowlists, rate limiting, and auth middleware', estimatedMinutes: 45 },
        ],
      },
      {
        title: '4. OpenAPI Docs & Containerization',
        tasks: [
          { title: 'Author OpenAPI / Swagger spec and Postman verification collection', estimatedMinutes: 50 },
          { title: 'Containerize API service with healthcheck probe and deploy', estimatedMinutes: 50 },
        ],
      },
    ],
  },
  data_pipeline: {
    defaultStack: ['Python', 'PostgreSQL', 'Apache Spark', 'Airflow', 'Docker'],
    milestones: [
      {
        title: '1. Ingestion & Schema Contracts',
        tasks: [
          { title: 'Define source-to-sink data contracts and schema evolution rules', estimatedMinutes: 45 },
          { title: 'Build idempotent ingestion connectors for batch CSV/JSON/API sources', estimatedMinutes: 60 },
          { title: 'Implement raw landing zone partitioning by ingestion date', estimatedMinutes: 40 },
        ],
      },
      {
        title: '2. Transformation & Batch/Stream Jobs',
        tasks: [
          { title: 'Write clean normalization, deduplication, and enrichment transforms', estimatedMinutes: 65 },
          { title: 'Build dimensional star schema (fact & dimension tables)', estimatedMinutes: 60 },
          { title: 'Optimize joins and aggregations for large dataset throughput', estimatedMinutes: 50 },
        ],
      },
      {
        title: '3. Data Quality & Storage Indexing',
        tasks: [
          { title: 'Add automated null, uniqueness, and range validation assertions', estimatedMinutes: 45 },
          { title: 'Configure warehouse partitioning, clustering, and serving indexes', estimatedMinutes: 45 },
        ],
      },
      {
        title: '4. Orchestration & Observability',
        tasks: [
          { title: 'Schedule DAG retries, backfill runs, and SLA failure alerts', estimatedMinutes: 50 },
          { title: 'Instrument pipeline latency metrics and publish lineage docs', estimatedMinutes: 45 },
        ],
      },
    ],
  },
};

export function invalidateProjectCaches() {
  queryCache.invalidatePrefixes([
    CACHE_PREFIXES.PROJECTS,
    CACHE_PREFIXES.WORKSPACE,
    CACHE_PREFIXES.NOTES,
  ]);
}

function computeWeightedProgress(milestones = [], tasks = []) {
  const mTotal = milestones.length;
  const tTotal = tasks.length;
  if (mTotal === 0 && tTotal === 0) return 0;

  const mDone = milestones.filter((m) => m.isCompleted).length;
  const tDone = tasks.filter((t) => t.isCompleted).length;

  const mRatio = mTotal > 0 ? mDone / mTotal : null;
  const tRatio = tTotal > 0 ? tDone / tTotal : null;

  if (mRatio !== null && tRatio !== null) {
    return Math.round((mRatio * 0.5 + tRatio * 0.5) * 100);
  }
  return Math.round((mRatio ?? tRatio ?? 0) * 100);
}

function formatProjectSummary(project) {
  const milestones = project.milestones || [];
  const tasks = project.tasks || [];
  const milestonesTotal = milestones.length;
  const milestonesCompleted = milestones.filter((m) => m.isCompleted).length;
  const tasksTotal = tasks.length;
  const tasksCompleted = tasks.filter((t) => t.isCompleted).length;
  const weightedProgress = computeWeightedProgress(milestones, tasks);

  return {
    id: project.id,
    title: project.title,
    description: project.description,
    architectureSummary: project.architectureSummary,
    status: project.status,
    techStack: project.techStack || [],
    githubUrl: project.githubUrl,
    liveUrl: project.liveUrl,
    targetDate: project.targetDate,
    roadmapId: project.roadmapId,
    roadmap: project.roadmap || null,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
    milestonesTotal,
    milestonesCompleted,
    tasksTotal,
    tasksCompleted,
    weightedProgress,
    linkedNotesCount: project._count?.notes ?? project.notes?.length ?? 0,
    resourcesCount: project._count?.resources ?? project.resources?.length ?? 0,
  };
}

export async function listProjects({ status } = {}) {
  const where = status ? { status } : {};

  const projects = await prisma.project.findMany({
    where,
    include: {
      roadmap: { select: { id: true, title: true } },
      milestones: {
        select: { id: true, isCompleted: true },
        orderBy: { sortOrder: 'asc' },
      },
      tasks: {
        select: { id: true, isCompleted: true },
        orderBy: { sortOrder: 'asc' },
      },
      _count: {
        select: { notes: true, resources: true },
      },
    },
    orderBy: [{ updatedAt: 'desc' }],
  });

  return projects.map(formatProjectSummary);
}

export async function getProjectById(id) {
  const project = await prisma.project.findUnique({
    where: { id },
    include: {
      roadmap: { select: { id: true, title: true } },
      milestones: {
        orderBy: { sortOrder: 'asc' },
        include: {
          tasks: {
            orderBy: { sortOrder: 'asc' },
          },
        },
      },
      tasks: {
        orderBy: { sortOrder: 'asc' },
      },
      resources: {
        orderBy: { title: 'asc' },
      },
      notes: {
        select: {
          id: true,
          title: true,
          templateType: true,
          updatedAt: true,
        },
        orderBy: { updatedAt: 'desc' },
      },
    },
  });

  if (!project) {
    throw new AppError('Project not found.', 404, 'NOT_FOUND');
  }

  const summary = formatProjectSummary(project);
  const ungroupedTasks = (project.tasks || []).filter((t) => !t.milestoneId);

  return {
    ...summary,
    milestones: project.milestones || [],
    ungroupedTasks,
    tasks: project.tasks || [],
    resources: project.resources || [],
    notes: project.notes || [],
  };
}

export async function createProject(payload) {
  const created = await prisma.project.create({
    data: {
      title: payload.title,
      description: payload.description ?? null,
      architectureSummary: payload.architectureSummary ?? null,
      status: payload.status || 'in_progress',
      techStack: payload.techStack ?? [],
      githubUrl: payload.githubUrl ?? null,
      liveUrl: payload.liveUrl ?? null,
      targetDate: payload.targetDate ?? null,
      roadmapId: payload.roadmapId ?? null,
    },
  });

  invalidateProjectCaches();
  return getProjectById(created.id);
}

export async function createProjectFromTemplate(payload) {
  const {
    template = 'blank',
    title,
    description = null,
    architectureSummary = null,
    status = 'in_progress',
    techStack = [],
    githubUrl = null,
    liveUrl = null,
    targetDate = null,
    roadmapId = null,
    moduleId = null,
  } = payload;

  let projectId;

  if (template === 'roadmap_capstone') {
    if (!roadmapId) {
      throw new AppError(
        'roadmapId is required when importing from a roadmap capstone.',
        400,
        'BAD_REQUEST'
      );
    }

    const roadmap = await prisma.roadmap.findUnique({
      where: { id: roadmapId },
      include: {
        modules: {
          where: moduleId ? { id: moduleId } : undefined,
          orderBy: { sortOrder: 'asc' },
          include: {
            days: {
              orderBy: { dayNumber: 'asc' },
              include: {
                tasks: {
                  orderBy: { title: 'asc' },
                },
              },
            },
          },
        },
      },
    });

    if (!roadmap) {
      throw new AppError('Source roadmap not found.', 404, 'NOT_FOUND');
    }

    const finalTitle =
      title?.trim() || `${roadmap.title} — Capstone Build`;

    projectId = await prisma.$transaction(async (tx) => {
      const createdProj = await tx.project.create({
        data: {
          title: finalTitle,
          description:
            description ??
            `Capstone build imported from roadmap "${roadmap.title}".`,
          architectureSummary,
          status,
          techStack:
            techStack.length > 0 ? techStack : ['React', 'Node.js', 'PostgreSQL'],
          githubUrl,
          liveUrl,
          targetDate,
          roadmapId: roadmap.id,
        },
      });

      let mOrder = 1;
      for (const mod of roadmap.modules) {
        const projectTypeTasks = [];
        const allModuleTasks = [];

        for (const day of mod.days) {
          for (const task of day.tasks) {
            const labeledTitle = `Day ${day.dayNumber}: ${task.title}`;
            allModuleTasks.push({
              title: labeledTitle,
              estimatedMinutes: task.estimatedMinutes || 45,
            });
            if (task.taskType === 'project') {
              projectTypeTasks.push({
                title: labeledTitle,
                estimatedMinutes: task.estimatedMinutes || 45,
              });
            }
          }
        }

        const chosenTasks =
          projectTypeTasks.length > 0
            ? projectTypeTasks
            : allModuleTasks.slice(0, 6);

        if (chosenTasks.length === 0) continue;

        const createdMilestone = await tx.projectMilestone.create({
          data: {
            projectId: createdProj.id,
            title: mod.title,
            sortOrder: mOrder,
          },
        });
        mOrder += 1;

        await tx.projectTask.createMany({
          data: chosenTasks.map((t, idx) => ({
            projectId: createdProj.id,
            milestoneId: createdMilestone.id,
            title: t.title,
            estimatedMinutes: t.estimatedMinutes,
            sortOrder: idx + 1,
          })),
        });
      }

      return createdProj.id;
    });
  } else {
    const blueprint = TEMPLATES[template] || TEMPLATES.blank;
    const resolvedStack =
      techStack.length > 0 ? techStack : blueprint.defaultStack;

    projectId = await prisma.$transaction(async (tx) => {
      const createdProj = await tx.project.create({
        data: {
          title: title.trim(),
          description,
          architectureSummary,
          status,
          techStack: resolvedStack,
          githubUrl,
          liveUrl,
          targetDate,
          roadmapId,
        },
      });

      for (let mIdx = 0; mIdx < blueprint.milestones.length; mIdx += 1) {
        const mSpec = blueprint.milestones[mIdx];
        const createdMilestone = await tx.projectMilestone.create({
          data: {
            projectId: createdProj.id,
            title: mSpec.title,
            sortOrder: mIdx + 1,
          },
        });

        if (mSpec.tasks.length > 0) {
          await tx.projectTask.createMany({
            data: mSpec.tasks.map((tSpec, tIdx) => ({
              projectId: createdProj.id,
              milestoneId: createdMilestone.id,
              title: tSpec.title,
              estimatedMinutes: tSpec.estimatedMinutes ?? 45,
              sortOrder: tIdx + 1,
            })),
          });
        }
      }

      return createdProj.id;
    });
  }

  invalidateProjectCaches();
  return getProjectById(projectId);
}

export async function updateProject(id, data) {
  const existing = await prisma.project.findUnique({ where: { id } });
  if (!existing) {
    throw new AppError('Project not found.', 404, 'NOT_FOUND');
  }

  await prisma.project.update({
    where: { id },
    data,
  });

  invalidateProjectCaches();
  return getProjectById(id);
}

export async function linkNoteToProject(projectId, noteId, unlink = false) {
  const [project, note] = await Promise.all([
    prisma.project.findUnique({ where: { id: projectId } }),
    prisma.note.findUnique({ where: { id: noteId } }),
  ]);

  if (!project) {
    throw new AppError('Project not found.', 404, 'NOT_FOUND');
  }
  if (!note) {
    throw new AppError('Note not found.', 404, 'NOT_FOUND');
  }

  await prisma.note.update({
    where: { id: noteId },
    data: { projectId: unlink ? null : projectId },
  });

  invalidateProjectCaches();
  return getProjectById(projectId);
}

export default {
  listProjects,
  getProjectById,
  createProject,
  createProjectFromTemplate,
  updateProject,
  linkNoteToProject,
  invalidateProjectCaches,
};
