import type { NextFunction, Request, Response } from 'express';

export function blockDeleteRequests(req: Request, res: Response, next: NextFunction): void {
  if (req.method === 'DELETE') {
    res.status(403).json({ success: false, message: 'Data deletion is disabled to protect stored records.' });
    return;
  }
  next();
}
