import { ZodError } from 'zod';

function formatZodIssues(issues) {
  return issues.map((issue) => ({
    path: issue.path.join('.'),
    message: issue.message,
    code: issue.code,
  }));
}

export function validateBody(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Request body validation failed.',
          details: formatZodIssues(result.error.issues),
        },
      });
    }
    req.validatedBody = result.data;
    req.body = result.data;
    return next();
  };
}

export function validateQuery(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.query);
    if (!result.success) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Query parameter validation failed.',
          details: formatZodIssues(result.error.issues),
        },
      });
    }
    req.validatedQuery = result.data;
    return next();
  };
}

export function validateParams(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.params);
    if (!result.success) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Route parameter validation failed.',
          details: formatZodIssues(result.error.issues),
        },
      });
    }
    req.validatedParams = result.data;
    return next();
  };
}

export function validate({ body, query, params }) {
  return (req, res, next) => {
    try {
      if (params) {
        req.validatedParams = params.parse(req.params);
      }
      if (query) {
        req.validatedQuery = query.parse(req.query);
      }
      if (body) {
        const parsedBody = body.parse(req.body);
        req.validatedBody = parsedBody;
        req.body = parsedBody;
      }
      return next();
    } catch (err) {
      if (err instanceof ZodError) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Request validation failed.',
            details: formatZodIssues(err.issues),
          },
        });
      }
      return next(err);
    }
  };
}
