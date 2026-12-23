import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { ENV } from '../config/env';
import { UserModel, IUserDocument } from '../models/User';
import { UserRole } from '@newswork/shared';

export interface AuthRequest extends Request {
  user?: IUserDocument;
}

export async function authenticate(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    let token = req.cookies?.[ENV.COOKIE_NAME];

    if (!token && req.headers.authorization?.startsWith('Bearer ')) {
      token = req.headers.authorization.split(' ')[1];
    }

    if (!token) {
      res.status(401).json({ success: false, message: 'Authentication required' });
      return;
    }

    const decoded = jwt.verify(token, ENV.JWT_SECRET) as { userId: string; role: UserRole };
    const user = await UserModel.findById(decoded.userId);

    if (!user) {
      res.status(401).json({ success: false, message: 'Account is deactivated or does not exist' });
      return;
    }

    if (!user.active) {
      if (user.role === UserRole.SUPER_ADMIN) {
        user.active = true;
        await user.save().catch(() => {});
      } else {
        res.status(401).json({ success: false, message: 'Account is deactivated or does not exist' });
        return;
      }
    }

    req.user = user;
    next();
  } catch (error) {
    res.status(401).json({ success: false, message: 'Invalid or expired session token' });
  }
}

export function requireRole(...roles: UserRole[]) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    if (!roles.includes(req.user.role)) {
      res.status(403).json({
        success: false,
        message: `Forbidden: requires one of [${roles.join(', ')}] permissions`,
      });
      return;
    }

    next();
  };
}
