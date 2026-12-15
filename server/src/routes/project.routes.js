import { Router } from 'express';
import { z } from 'zod';
import prisma from '../config/prisma.js';
import { AppError, asyncHandler } from '../middleware/error.middleware.js';
import {
  validateBody,
  validateParams,
  validateQuery,
} from '../middleware/validate.middleware.js';
import projectService, {
  invalidateProjectCaches,
} from '../services/project.service.js';
import { IST_DATE_REGEX } from '../utils/istDate.util.js';
import queryCache, { CACHE_PREFIXES } from '../utils/queryCache.js';

const router = Router();

const PROJECT_STATUSES = z.enum([
  'planning',
  'in_progress',
  'deployed',
  'completed',
  'planned',
  'paused',
]);

const uuidParamsSchema = z.object({
  id: z.string().uuid('Invalid project ID'),
});

const milestoneParamsSchema = z.object({
  milestoneId: z.string().uuid('Invalid milestone ID'),
});

const taskParamsSchema = z.object({
  taskId: z.string().uuid('Invalid project task ID'),
});

const resourceParamsSchema = z.object({
  resourceId: z.string().uuid('Invalid project resource ID'),
});

const listQuerySchema = z.object({
  status: PROJECT_STATUSES.optional(),
});

const createProjectSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(3000).optional().nullable(),
  architectureSummary: z.string().max(50000).optional().nullable(),
  status: PROJECT_STATUSES.optional().default('in_progress'),
  techStack: z.array(z.string().trim().min(1).max(40)).max(25).optional().default([]),
  githubUrl: z.string().trim().url().optional().nullable(),
  liveUrl: z.string().trim().url().optional().nullable(),
  targetDate: z.string().regex(IST_DATE_REGEX).optional().nullable(),
  roadmapId: z.string().uuid().optional().nullable(),
});

const fromTemplateSchema = z.object({
  template: z
    .enum([
      'blank',
      'fullstack_web',
      'backend_api',
      'data_pipeline',
      'roadmap_capstone',
    ])
    .default('blank'),
  title: z.string().trim().max(200).optional().default(''),
  description: z.string().trim().max(3000).optional().nullable(),
  architectureSummary: z.string().max(50000).optional().nullable(),
  status: PROJECT_STATUSES.optional().default('in_progress'),
  techStack: z.array(z.string().trim().min(1).max(40)).max(25).optional().default([]),
  githubUrl: z.string().trim().url().optional().nullable(),
  liveUrl: z.string().trim().url().optional().nullable(),
  targetDate: z.string().regex(IST_DATE_REGEX).optional().nullable(),
  roadmapId: z.string().uuid().optional().nullable(),
  moduleId: z.string().uuid().optional().nullable(),
});

const updateProjectSchema = createProjectSchema.partial();

const createMilestoneSchema = z.object({
  title: z.string().trim().min(1).max(200),
  isCompleted: z.boolean().optional().default(false),
  sortOrder: z.number().int().min(0).optional(),
});

const updateMilestoneSchema = createMilestoneSchema.partial();

const createProjectTaskSchema = z.object({
  title: z.string().trim().min(1).max(250),
  milestoneId: z.string().uuid().optional().nullable(),
  isCompleted: z.boolean().optional().default(false),
  estimatedMinutes: z.number().int().min(5).max(480).optional().default(45),
  sortOrder: z.number().int().min(0).optional(),
});

const updateProjectTaskSchema = createProjectTaskSchema.partial();

const createResourceSchema = z.object({
  title: z.string().trim().min(1).max(200),
  url: z.string().trim().url(),
  resourceType: z
    .enum(['link', 'docs', 'repo', 'design', 'video', 'figma', 'postman', 'swagger', 'erd', 'dashboard'])
    .optional()
    .default('link'),
});

const linkNoteSchema = z.object({
  noteId: z.string().uuid('Invalid note ID'),
  unlink: z.boolean().optional().default(false),
});

router.get(
  '/',
  validateQuery(listQuerySchema),
  asyncHandler(async (req, res) => {
    const { status } = req.validatedQuery;
    const cacheKey = `${CACHE_PREFIXES.PROJECTS}list:${status || 'all'}`;
    const projects = await queryCache.getOrSet(cacheKey, () =>
      projectService.listProjects({ status })
    );
    res.json({ success: true, data: projects });
  })
);

router.post(
  '/from-template',
  validateBody(fromTemplateSchema),
  asyncHandler(async (req, res) => {
    const body = req.validatedBody;
    if (body.template !== 'roadmap_capstone' && !body.title?.trim()) {
      throw new AppError('Project title is required.', 400, 'BAD_REQUEST');
    }
    const project = await projectService.createProjectFromTemplate(body);
    res.status(201).json({ success: true, data: project });
  })
);

router.get(
  '/:id',
  validateParams(uuidParamsSchema),
  asyncHandler(async (req, res) => {
    const { id } = req.validatedParams;
    const cacheKey = `${CACHE_PREFIXES.PROJECTS}detail:${id}`;

    const project = await queryCache.getOrSet(cacheKey, () =>
      projectService.getProjectById(id)
    );

    res.json({ success: true, data: project });
  })
);

router.post(
  '/',
  validateBody(createProjectSchema),
  asyncHandler(async (req, res) => {
    const project = await projectService.createProject(req.validatedBody);
    res.status(201).json({ success: true, data: project });
  })
);

router.patch(
  '/:id',
  validateParams(uuidParamsSchema),
  validateBody(updateProjectSchema),
  asyncHandler(async (req, res) => {
    const project = await projectService.updateProject(
      req.validatedParams.id,
      req.validatedBody
    );
    res.json({ success: true, data: project });
  })
);

router.delete(
  '/:id',
  validateParams(uuidParamsSchema),
  asyncHandler(async (req, res) => {
    const { id } = req.validatedParams;
    const existing = await prisma.project.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError('Project not found.', 404, 'NOT_FOUND');
    }
    await prisma.project.delete({ where: { id } });
    invalidateProjectCaches();
    res.json({ success: true, data: { deleted: true, id } });
  })
);

router.post(
  '/:id/notes/link',
  validateParams(uuidParamsSchema),
  validateBody(linkNoteSchema),
  asyncHandler(async (req, res) => {
    const project = await projectService.linkNoteToProject(
      req.validatedParams.id,
      req.validatedBody.noteId,
      req.validatedBody.unlink
    );
    res.json({ success: true, data: project });
  })
);

router.post(
  '/:id/milestones',
  validateParams(uuidParamsSchema),
  validateBody(createMilestoneSchema),
  asyncHandler(async (req, res) => {
    const { id } = req.validatedParams;
    const project = await prisma.project.findUnique({ where: { id } });
    if (!project) {
      throw new AppError('Project not found.', 404, 'NOT_FOUND');
    }

    let sortOrder = req.validatedBody.sortOrder;
    if (sortOrder === undefined) {
      const count = await prisma.projectMilestone.count({ where: { projectId: id } });
      sortOrder = count + 1;
    }

    const milestone = await prisma.projectMilestone.create({
      data: {
        projectId: id,
        title: req.validatedBody.title,
        isCompleted: req.validatedBody.isCompleted ?? false,
        sortOrder,
      },
    });
    await prisma.project.update({
      where: { id },
      data: { updatedAt: new Date() },
    });
    invalidateProjectCaches();
    res.status(201).json({ success: true, data: milestone });
  })
);

router.patch(
  '/milestones/:milestoneId',
  validateParams(milestoneParamsSchema),
  validateBody(updateMilestoneSchema),
  asyncHandler(async (req, res) => {
    const { milestoneId } = req.validatedParams;
    const existing = await prisma.projectMilestone.findUnique({
      where: { id: milestoneId },
    });
    if (!existing) {
      throw new AppError('Milestone not found.', 404, 'NOT_FOUND');
    }
    const updated = await prisma.projectMilestone.update({
      where: { id: milestoneId },
      data: req.validatedBody,
    });
    invalidateProjectCaches();
    res.json({ success: true, data: updated });
  })
);

router.delete(
  '/milestones/:milestoneId',
  validateParams(milestoneParamsSchema),
  asyncHandler(async (req, res) => {
    const { milestoneId } = req.validatedParams;
    const existing = await prisma.projectMilestone.findUnique({
      where: { id: milestoneId },
    });
    if (!existing) {
      throw new AppError('Milestone not found.', 404, 'NOT_FOUND');
    }
    await prisma.projectMilestone.delete({ where: { id: milestoneId } });
    invalidateProjectCaches();
    res.json({ success: true, data: { deleted: true, id: milestoneId } });
  })
);

router.post(
  '/:id/tasks',
  validateParams(uuidParamsSchema),
  validateBody(createProjectTaskSchema),
  asyncHandler(async (req, res) => {
    const { id } = req.validatedParams;
    const project = await prisma.project.findUnique({ where: { id } });
    if (!project) {
      throw new AppError('Project not found.', 404, 'NOT_FOUND');
    }

    let sortOrder = req.validatedBody.sortOrder;
    if (sortOrder === undefined) {
      const count = await prisma.projectTask.count({ where: { projectId: id } });
      sortOrder = count + 1;
    }

    const task = await prisma.projectTask.create({
      data: {
        projectId: id,
        milestoneId: req.validatedBody.milestoneId ?? null,
        title: req.validatedBody.title,
        isCompleted: req.validatedBody.isCompleted ?? false,
        estimatedMinutes: req.validatedBody.estimatedMinutes ?? 45,
        sortOrder,
      },
    });
    await prisma.project.update({
      where: { id },
      data: { updatedAt: new Date() },
    });
    invalidateProjectCaches();
    res.status(201).json({ success: true, data: task });
  })
);

router.patch(
  '/tasks/:taskId',
  validateParams(taskParamsSchema),
  validateBody(updateProjectTaskSchema),
  asyncHandler(async (req, res) => {
    const { taskId } = req.validatedParams;
    const existing = await prisma.projectTask.findUnique({
      where: { id: taskId },
    });
    if (!existing) {
      throw new AppError('Project task not found.', 404, 'NOT_FOUND');
    }
    const updated = await prisma.projectTask.update({
      where: { id: taskId },
      data: req.validatedBody,
    });
    await prisma.project.update({
      where: { id: existing.projectId },
      data: { updatedAt: new Date() },
    });
    invalidateProjectCaches();
    res.json({ success: true, data: updated });
  })
);

router.delete(
  '/tasks/:taskId',
  validateParams(taskParamsSchema),
  asyncHandler(async (req, res) => {
    const { taskId } = req.validatedParams;
    const existing = await prisma.projectTask.findUnique({
      where: { id: taskId },
    });
    if (!existing) {
      throw new AppError('Project task not found.', 404, 'NOT_FOUND');
    }
    await prisma.projectTask.delete({ where: { id: taskId } });
    invalidateProjectCaches();
    res.json({ success: true, data: { deleted: true, id: taskId } });
  })
);

router.post(
  '/:id/resources',
  validateParams(uuidParamsSchema),
  validateBody(createResourceSchema),
  asyncHandler(async (req, res) => {
    const { id } = req.validatedParams;
    const project = await prisma.project.findUnique({ where: { id } });
    if (!project) {
      throw new AppError('Project not found.', 404, 'NOT_FOUND');
    }
    const resource = await prisma.projectResource.create({
      data: { projectId: id, ...req.validatedBody },
    });
    invalidateProjectCaches();
    res.status(201).json({ success: true, data: resource });
  })
);

router.delete(
  '/resources/:resourceId',
  validateParams(resourceParamsSchema),
  asyncHandler(async (req, res) => {
    const { resourceId } = req.validatedParams;
    const existing = await prisma.projectResource.findUnique({
      where: { id: resourceId },
    });
    if (!existing) {
      throw new AppError('Project resource not found.', 404, 'NOT_FOUND');
    }
    await prisma.projectResource.delete({ where: { id: resourceId } });
    invalidateProjectCaches();
    res.json({ success: true, data: { deleted: true, id: resourceId } });
  })
);

export default router;
