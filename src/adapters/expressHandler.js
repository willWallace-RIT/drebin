import { createHttpHandler } from './httpHandler.js';

/**
 * Drop-in middleware for Express / Connect-compatible apps.
 * Usage:
 *   app.use(createExpressMiddleware(drebin, { basePath: '/api/drebin' }));
 */
export function createExpressMiddleware(drebin, options = {}) {
  const handle = createHttpHandler(drebin, options);
  return async function drebinMiddleware(req, res, next) {
    try {
      const handled = await handle(req, res);
      if (!handled && typeof next === 'function') next();
    } catch (err) {
      if (typeof next === 'function') next(err);
      else {
        res.statusCode = 500;
        res.end(JSON.stringify({ error: err.message }));
      }
    }
  };
}
