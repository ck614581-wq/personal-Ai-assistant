import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { SERVER_CONFIG } from '../config/env.ts';

interface RateBucket {
  count: number;
  resetAtMs: number;
}

const ipBuckets = new Map<string, RateBucket>();

// Periodically prune expired buckets so memory stays bounded
setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of ipBuckets.entries()) {
    if (bucket.resetAtMs <= now) {
      ipBuckets.delete(key);
    }
  }
}, 60_000).unref();

export function securityHeaders(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Request-Id', crypto.randomUUID());
  next();
}

export function apiRateLimiter(req: Request, res: Response, next: NextFunction): void {
  const clientKey = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const existing = ipBuckets.get(clientKey);

  if (!existing || existing.resetAtMs <= now) {
    ipBuckets.set(clientKey, {
      count: 1,
      resetAtMs: now + SERVER_CONFIG.rateLimit.windowMs,
    });
    next();
    return;
  }

  existing.count += 1;
  if (existing.count > SERVER_CONFIG.rateLimit.maxRequestsPerWindow) {
    const retryAfterSec = Math.max(1, Math.ceil((existing.resetAtMs - now) / 1000));
    res.setHeader('Retry-After', String(retryAfterSec));
    res.status(429).json({ error: 'Too many requests. Please slow down and try again shortly.' });
    return;
  }

  next();
}
