import type { NextFunction, Request, Response } from 'express';
import { resolveAuthContext, type AuthContext } from '../services/authService.ts';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      authContext?: AuthContext;
    }
  }
}

export function attachAuthContext(req: Request, _res: Response, next: NextFunction): void {
  req.authContext = resolveAuthContext(req.headers.authorization);
  next();
}
