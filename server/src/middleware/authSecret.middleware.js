import crypto from 'node:crypto';

/**
 * Protects all mutating routes (POST, PUT, PATCH, DELETE) using
 * a timing-safe comparison of the x-app-access-secret header.
 */
export function appAccessSecretGuard(req, res, next) {
  const configuredSecret = process.env.APP_ACCESS_SECRET;

  if (!configuredSecret) {
    return res.status(500).json({
      success: false,
      error: {
        code: 'SERVER_MISCONFIGURED',
        message: 'APP_ACCESS_SECRET is not configured on the server.',
      },
    });
  }

  const providedHeader = req.headers['x-app-access-secret'];
  const providedSecret = Array.isArray(providedHeader)
    ? providedHeader[0]
    : providedHeader;

  if (typeof providedSecret !== 'string' || providedSecret.length === 0) {
    return res.status(401).json({
      success: false,
      error: {
        code: 'UNAUTHORIZED',
        message: 'Missing x-app-access-secret header.',
      },
    });
  }

  const expectedBuf = Buffer.from(configuredSecret, 'utf8');
  const providedBuf = Buffer.from(providedSecret, 'utf8');

  if (
    expectedBuf.length !== providedBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, providedBuf)
  ) {
    return res.status(403).json({
      success: false,
      error: {
        code: 'FORBIDDEN',
        message: 'Invalid x-app-access-secret header.',
      },
    });
  }

  return next();
}
