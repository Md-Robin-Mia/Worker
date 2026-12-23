import { Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { ENV } from '../config/env';
import { UserModel } from '../models/User';
import { AuthRequest } from '../middleware/auth';
import { logActivity } from '../services/activity.service';
import { ActivityAction, UserRole, validateAvatarValue } from '@newswork/shared';

export async function login(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { email, password } = req.body;
    const cleanEmail = (email || '').trim().toLowerCase();
    const cleanPassword = (password || '').trim();

    console.log(`[Auth] Login attempt for: "${cleanEmail}"`);
    const user = await UserModel.findOne({ email: cleanEmail }).populate('departmentId');

    if (!user) {
      console.warn(`[Auth] User not found for email: "${cleanEmail}"`);
      res.status(401).json({ success: false, message: 'Invalid email or password' });
      return;
    }

    if (!user.active) {
      if (user.role === UserRole.SUPER_ADMIN) {
        user.active = true;
        await user.save();
      } else {
        res.status(403).json({ success: false, message: 'Your account has been deactivated by an administrator' });
        return;
      }
    }

    const isMatch = await bcrypt.compare(cleanPassword, user.passwordHash);
    if (!isMatch) {
      console.warn(`[Auth] Password mismatch for user: "${cleanEmail}"`);
      res.status(401).json({ success: false, message: 'Invalid email or password' });
      return;
    }

    console.log(`[Auth] User authenticated successfully: "${cleanEmail}" (${user.role})`);

    const token = jwt.sign(
      { userId: user._id.toString(), role: user.role },
      ENV.JWT_SECRET,
      { expiresIn: '7d' }
    );

    const isProd = ENV.NODE_ENV === 'production';
    res.cookie(ENV.COOKIE_NAME, token, {
      httpOnly: true,
      secure: isProd,
      sameSite: isProd ? 'none' : 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    await logActivity({
      userId: user._id,
      userName: user.name,
      userRole: user.role,
      action: ActivityAction.USER_LOGIN,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });

    res.json({
      success: true,
      data: {
        token,
        user: {
          id: user._id,
          name: user.name,
          email: user.email,
          role: user.role,
          department: user.departmentId,
          phone: user.phone,
          avatarUrl: user.avatarUrl,
        },
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

export async function logout(req: AuthRequest, res: Response): Promise<void> {
  try {
    if (req.user) {
      await logActivity({
        userId: req.user._id,
        userName: req.user.name,
        userRole: req.user.role,
        action: ActivityAction.USER_LOGOUT,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });
    }

    const isProd = ENV.NODE_ENV === 'production';
    res.clearCookie(ENV.COOKIE_NAME, {
      httpOnly: true,
      secure: isProd,
      sameSite: isProd ? 'none' : 'lax',
    });
    res.json({ success: true, message: 'Logged out successfully' });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

export async function getMe(req: AuthRequest, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const user = await UserModel.findById(req.user._id).populate('departmentId');
    res.json({
      success: true,
      data: {
        id: user?._id,
        name: user?.name,
        email: user?.email,
        role: user?.role,
        department: user?.departmentId,
        phone: user?.phone,
        avatarUrl: user?.avatarUrl,
        active: user?.active,
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

export async function updateMyProfile(req: AuthRequest, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const user = await UserModel.findById(req.user._id).populate('departmentId');
    if (!user) {
      res.status(404).json({ success: false, message: 'User not found' });
      return;
    }

    const { name, avatarUrl } = req.body as { name?: string; avatarUrl?: string | null };

    if (name !== undefined) {
      const trimmedName = String(name).trim();
      if (trimmedName.length < 2) {
        res.status(400).json({ success: false, message: 'Name must be at least 2 characters' });
        return;
      }
      user.name = trimmedName;
    }

    if (avatarUrl !== undefined) {
      const validation = validateAvatarValue(avatarUrl);
      if (!validation.valid) {
        res.status(400).json({ success: false, message: validation.error || 'Invalid profile picture' });
        return;
      }
      user.avatarUrl = validation.value;
    }

    await user.save();

    await logActivity({
      userId: user._id,
      userName: user.name,
      userRole: user.role,
      action: ActivityAction.UPDATE_USER,
      recordId: user._id.toString(),
      recordType: 'User',
      metadata: { selfProfileUpdate: true, hasAvatar: Boolean(user.avatarUrl) },
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });

    res.json({
      success: true,
      message: 'Profile updated successfully',
      data: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        department: user.departmentId,
        phone: user.phone,
        avatarUrl: user.avatarUrl,
        active: user.active,
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}
