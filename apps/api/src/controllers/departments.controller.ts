import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import { DepartmentModel } from '../models/Department';
import { UserModel } from '../models/User';
import { logActivity } from '../services/activity.service';
import { ActivityAction, UserRole } from '@newswork/shared';
import mongoose from 'mongoose';

export async function getDepartments(req: AuthRequest, res: Response): Promise<void> {
  try {
    const departments = await DepartmentModel.find().populate('managerId', 'name email').sort({ name: 1 });

    const departmentStats = await Promise.all(
      departments.map(async (dep) => {
        const workerCount = await UserModel.countDocuments({
          departmentId: dep._id,
          role: UserRole.WORKER,
        });
        return {
          id: dep._id,
          name: dep.name,
          code: dep.code,
          description: dep.description,
          manager: dep.managerId,
          active: dep.active,
          workerCount,
          createdAt: dep.createdAt,
        };
      })
    );

    res.json({ success: true, data: departmentStats });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

export async function createDepartment(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { name, code, description, managerId, active } = req.body;

    const existing = await DepartmentModel.findOne({
      $or: [{ name: name.trim() }, { code: code.trim().toUpperCase() }],
    });

    if (existing) {
      res.status(400).json({ success: false, message: 'Department name or code already exists' });
      return;
    }

    const department = await DepartmentModel.create({
      name: name.trim(),
      code: code.trim().toUpperCase(),
      description,
      managerId: managerId ? new mongoose.Types.ObjectId(managerId) : null,
      active: active !== undefined ? active : true,
    });

    if (managerId) {
      await UserModel.findByIdAndUpdate(managerId, {
        role: UserRole.MANAGER,
        departmentId: department._id,
      });
    }

    if (req.user) {
      await logActivity({
        userId: req.user._id,
        userName: req.user.name,
        userRole: req.user.role,
        action: ActivityAction.CREATE_DEPARTMENT,
        recordId: department._id.toString(),
        recordType: 'Department',
        metadata: { name: department.name, code: department.code },
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });
    }

    res.status(201).json({
      success: true,
      message: 'Department created successfully',
      data: department,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

export async function updateDepartment(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { id } = req.params;
    const { name, code, description, managerId, active } = req.body;

    const department = await DepartmentModel.findById(id);
    if (!department) {
      res.status(404).json({ success: false, message: 'Department not found' });
      return;
    }

    if (name) department.name = name.trim();
    if (code) department.code = code.trim().toUpperCase();
    if (description !== undefined) department.description = description;
    if (active !== undefined) department.active = active;

    if (managerId !== undefined) {
      department.managerId = managerId ? new mongoose.Types.ObjectId(managerId) : null;
      if (managerId) {
        await UserModel.findByIdAndUpdate(managerId, {
          role: UserRole.MANAGER,
          departmentId: department._id,
        });
      }
    }

    await department.save();

    res.json({
      success: true,
      message: 'Department updated successfully',
      data: department,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}
