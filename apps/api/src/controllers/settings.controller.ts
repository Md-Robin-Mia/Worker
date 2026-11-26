import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import { SystemSettingModel } from '../models/SystemSetting';
import { logActivity } from '../services/activity.service';
import { ActivityAction } from '@newswork/shared';

export async function getSettings(req: AuthRequest, res: Response): Promise<void> {
  try {
    const settings = await SystemSettingModel.find();
    const config: Record<string, any> = {
      defaultNewsTarget: 10,
      defaultVideoTarget: 5,
      timezone: 'Asia/Dhaka',
      autoApproval: true,
    };

    settings.forEach((s) => {
      config[s.key] = s.value;
    });

    res.json({ success: true, data: config });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

export async function updateSettings(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { defaultNewsTarget, defaultVideoTarget, autoApproval, timezone } = req.body;

    const updates: Array<{ key: string; value: any; description: string }> = [];

    if (defaultNewsTarget !== undefined) {
      updates.push({
        key: 'defaultNewsTarget',
        value: Number(defaultNewsTarget),
        description: 'Default daily news target assigned to workers',
      });
    }

    if (defaultVideoTarget !== undefined) {
      updates.push({
        key: 'defaultVideoTarget',
        value: Number(defaultVideoTarget),
        description: 'Default daily video upload target assigned to workers',
      });
    }

    if (autoApproval !== undefined) {
      updates.push({
        key: 'autoApproval',
        value: Boolean(autoApproval),
        description: 'Automatic instant approval of valid submissions',
      });
    }

    if (timezone) {
      updates.push({
        key: 'timezone',
        value: String(timezone),
        description: 'Operational timezone for daily target calculations',
      });
    }

    for (const item of updates) {
      await SystemSettingModel.findOneAndUpdate(
        { key: item.key },
        {
          key: item.key,
          value: item.value,
          description: item.description,
          updatedBy: req.user?._id,
        },
        { upsert: true, new: true }
      );
    }

    if (req.user) {
      await logActivity({
        userId: req.user._id,
        userName: req.user.name,
        userRole: req.user.role,
        action: ActivityAction.UPDATE_SYSTEM_SETTINGS,
        recordId: 'system_settings',
        recordType: 'SystemSetting',
        metadata: { defaultNewsTarget, defaultVideoTarget, autoApproval, timezone },
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });
    }

    res.json({
      success: true,
      message: 'System settings updated successfully',
      data: req.body,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}
