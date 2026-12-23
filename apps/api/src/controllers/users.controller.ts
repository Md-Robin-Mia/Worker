import { Response } from 'express';
import bcrypt from 'bcryptjs';
import { AuthRequest } from '../middleware/auth';
import { UserModel } from '../models/User';
import { DepartmentModel } from '../models/Department';
import { NewsSubmissionModel } from '../models/NewsSubmission';
import { VideoSubmissionModel } from '../models/VideoSubmission';
import { DailyTargetModel } from '../models/DailyTarget';
import { NotificationModel } from '../models/Notification';
import { logActivity } from '../services/activity.service';
import {
  getDhakaDateString,
  getWorkerTargetProgress,
  clearEnsuredDefaultTargetDate,
} from '../services/target.service';
import {
  UserRole,
  ActivityAction,
  SubmissionStatus,
  validateAvatarValue,
  normalizeOffDays,
  diffOffDays,
} from '@newswork/shared';
import mongoose from 'mongoose';

export async function getUsers(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { role, departmentId, active, search } = req.query;
    const query: any = {};

    if (role && Object.values(UserRole).includes(role as UserRole)) {
      query.role = role;
    }

    // Manager department scoping: show workers in their department + general unassigned workers, or all workers if manager has no department
    if (req.user?.role === UserRole.MANAGER) {
      query.role = UserRole.WORKER;
      if (req.user.departmentId) {
        query.$or = [
          { departmentId: req.user.departmentId },
          { departmentId: null },
          { departmentId: { $exists: false } },
        ];
      }
    } else if (departmentId) {
      query.departmentId = new mongoose.Types.ObjectId(departmentId as string);
    }

    if (active !== undefined) {
      query.active = active === 'true';
    }

    if (search) {
      query.$or = [
        { name: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
      ];
    }

    const users = await UserModel.find(query).populate('departmentId').sort({ createdAt: -1 });

    res.json({
      success: true,
      data: users.map((u) => ({
        id: u._id,
        name: u.name,
        email: u.email,
        role: u.role,
        department: u.departmentId,
        phone: u.phone,
        avatarUrl: u.avatarUrl,
        active: u.role === UserRole.SUPER_ADMIN ? true : u.active,
        offDays: normalizeOffDays(u.offDays),
        createdAt: u.createdAt,
      })),
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}
export async function getWorkerProfile(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { id } = req.params;
    const worker = await UserModel.findById(id).populate('departmentId');

    if (!worker) {
      res.status(404).json({ success: false, message: 'Worker not found' });
      return;
    }

    const todayDate = getDhakaDateString();
    const [progress, totalNews, totalVideos, flaggedNews, flaggedVideos, revokedNews, revokedVideos] =
      await Promise.all([
        getWorkerTargetProgress(worker._id.toString()),
        NewsSubmissionModel.countDocuments({ workerId: worker._id, status: { $ne: SubmissionStatus.REVOKED } }),
        VideoSubmissionModel.countDocuments({ workerId: worker._id, status: { $ne: SubmissionStatus.REVOKED } }),
        NewsSubmissionModel.countDocuments({ workerId: worker._id, status: SubmissionStatus.FLAGGED }),
        VideoSubmissionModel.countDocuments({ workerId: worker._id, status: SubmissionStatus.FLAGGED }),
        NewsSubmissionModel.countDocuments({ workerId: worker._id, status: SubmissionStatus.REVOKED }),
        VideoSubmissionModel.countDocuments({ workerId: worker._id, status: SubmissionStatus.REVOKED }),
      ]);

    const targetHistory = await DailyTargetModel.find({ workerId: worker._id })
      .sort({ date: -1 })
      .limit(14);

    res.json({
      success: true,
      data: {
        worker: {
          id: worker._id,
          name: worker.name,
          email: worker.email,
          role: worker.role,
          department: worker.departmentId,
          phone: worker.phone,
          avatarUrl: worker.avatarUrl,
          active: worker.role === UserRole.SUPER_ADMIN ? true : worker.active,
          offDays: normalizeOffDays(worker.offDays),
          createdAt: worker.createdAt,
        },
        stats: {
          today: progress,
          totalNews,
          totalVideos,
          totalWorks: totalNews + totalVideos,
          flaggedCount: flaggedNews + flaggedVideos,
          revokedCount: revokedNews + revokedVideos,
        },
        targetHistory,
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

export async function createUser(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { name, email, password, role, departmentId, phone, avatarUrl, active } = req.body;

    const existing = await UserModel.findOne({ email: email.toLowerCase() });
    if (existing) {
      res.status(400).json({ success: false, message: 'Email is already registered' });
      return;
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password, salt);

    const validDeptId = departmentId && mongoose.Types.ObjectId.isValid(departmentId)
      ? new mongoose.Types.ObjectId(departmentId)
      : null;

    let resolvedAvatar = '';
    if (avatarUrl !== undefined && avatarUrl !== null && String(avatarUrl).trim() !== '') {
      const validation = validateAvatarValue(avatarUrl);
      if (!validation.valid) {
        res.status(400).json({ success: false, message: validation.error || 'Invalid avatar URL' });
        return;
      }
      resolvedAvatar = validation.value;
    }

    const resolvedRole = role || UserRole.WORKER;
    const user = await UserModel.create({
      name,
      email: email.toLowerCase(),
      passwordHash,
      role: resolvedRole,
      departmentId: validDeptId,
      phone,
      avatarUrl: resolvedAvatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(name)}`,
      active: resolvedRole === UserRole.SUPER_ADMIN ? true : active !== undefined ? active : true,
    });

    if (req.user) {
      await logActivity({
        userId: req.user._id,
        userName: req.user.name,
        userRole: req.user.role,
        action: ActivityAction.CREATE_USER,
        recordId: user._id.toString(),
        recordType: 'User',
        metadata: { name: user.name, email: user.email, role: user.role },
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });
    }

    res.status(201).json({
      success: true,
      message: `${role} created successfully`,
      data: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        departmentId: user.departmentId,
        phone: user.phone,
        avatarUrl: user.avatarUrl,
        active: user.active,
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

export async function updateUser(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { id } = req.params;
    const { name, email, password, role, departmentId, phone, avatarUrl, active } = req.body;

    const user = await UserModel.findById(id);
    if (!user) {
      res.status(404).json({ success: false, message: 'User not found' });
      return;
    }

    if (name) user.name = name;
    if (email) user.email = email.toLowerCase();
    if (phone !== undefined) user.phone = phone;
    if (avatarUrl !== undefined) {
      const validation = validateAvatarValue(avatarUrl);
      if (!validation.valid) {
        res.status(400).json({ success: false, message: validation.error || 'Invalid avatar URL' });
        return;
      }
      user.avatarUrl = validation.value;
    }
    const nextRole = role && req.user?.role === UserRole.SUPER_ADMIN ? role : user.role;
    const isSuperAdmin = user.role === UserRole.SUPER_ADMIN || nextRole === UserRole.SUPER_ADMIN;

    if (isSuperAdmin && active === false) {
      res.status(400).json({
        success: false,
        message: 'Super Admin account cannot be deactivated',
      });
      return;
    }

    if (isSuperAdmin) {
      user.active = true;
    } else if (active !== undefined) {
      user.active = active;
    }
    if (departmentId !== undefined) {
      user.departmentId = departmentId && mongoose.Types.ObjectId.isValid(departmentId)
        ? new mongoose.Types.ObjectId(departmentId)
        : null;
    }

    // Role can only be changed by SUPER_ADMIN
    if (role && req.user?.role === UserRole.SUPER_ADMIN) {
      user.role = role;
    }

    if (password) {
      const salt = await bcrypt.genSalt(10);
      user.passwordHash = await bcrypt.hash(password, salt);
    }

    await user.save();

    if (req.user) {
      await logActivity({
        userId: req.user._id,
        userName: req.user.name,
        userRole: req.user.role,
        action: ActivityAction.UPDATE_USER,
        recordId: user._id.toString(),
        recordType: 'User',
        metadata: { updatedUserId: user._id },
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });
    }

    res.json({
      success: true,
      message: 'User updated successfully',
      data: user,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

export async function updateWorkerOffDays(req: AuthRequest, res: Response): Promise<void> {
  try {
    const rawId = req.params.id;
    const id = Array.isArray(rawId) ? rawId[0] : rawId;
    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      res.status(400).json({ success: false, message: 'Invalid worker ID' });
      return;
    }

    const worker = await UserModel.findById(id);
    if (!worker) {
      res.status(404).json({ success: false, message: 'Worker not found' });
      return;
    }

    if (worker.role !== UserRole.WORKER) {
      res.status(400).json({ success: false, message: 'Offdays can only be configured for workers' });
      return;
    }

    // Manager department scoping mirrors getUsers
    if (req.user?.role === UserRole.MANAGER && req.user.departmentId) {
      const workerDept = worker.departmentId ? worker.departmentId.toString() : null;
      const managerDept = req.user.departmentId.toString();
      if (workerDept && workerDept !== managerDept) {
        res.status(403).json({
          success: false,
          message: 'You can only manage offdays for workers in your department',
        });
        return;
      }
    }

    const previousOffDays = normalizeOffDays(worker.offDays);
    const nextOffDays = normalizeOffDays(req.body?.offDays);
    const { added, removed } = diffOffDays(previousOffDays, nextOffDays);

    worker.offDays = nextOffDays;
    await worker.save();

    const assignerId = req.user?._id || worker._id;

    // Force 0/0 daily targets on all newly added offdays so no target is given or penalized
    if (added.length > 0) {
      await Promise.all(
        added.map((dateStr) =>
          DailyTargetModel.findOneAndUpdate(
            { workerId: worker._id, date: dateStr },
            {
              $set: {
                newsTarget: 0,
                videoTarget: 0,
                assignedBy: assignerId,
              },
            },
            { upsert: true }
          )
        )
      );
      added.forEach((dateStr) => clearEnsuredDefaultTargetDate(dateStr));
    }

    // For removed offdays, clear auto-zeroed 0/0 placeholders so normal targets resume
    if (removed.length > 0) {
      await DailyTargetModel.deleteMany({
        workerId: worker._id,
        date: { $in: removed },
        newsTarget: 0,
        videoTarget: 0,
      });
      removed.forEach((dateStr) => clearEnsuredDefaultTargetDate(dateStr));
    }

    if (req.user) {
      await logActivity({
        userId: req.user._id,
        userName: req.user.name,
        userRole: req.user.role,
        action: ActivityAction.UPDATE_USER,
        recordId: worker._id.toString(),
        recordType: 'User',
        metadata: {
          workerName: worker.name,
          offDaysCount: nextOffDays.length,
          addedOffDays: added,
          removedOffDays: removed,
        },
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });
    }

    res.json({
      success: true,
      message: `Offdays updated for ${worker.name}`,
      data: {
        id: worker._id,
        offDays: nextOffDays,
        added,
        removed,
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

