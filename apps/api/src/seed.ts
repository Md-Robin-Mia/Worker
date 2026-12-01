import bcrypt from 'bcryptjs';
import { connectDB } from './config/db';
import { UserModel } from './models/User';
import { DepartmentModel } from './models/Department';
import { NewspaperModel } from './models/Newspaper';
import { FacebookPageModel } from './models/FacebookPage';
import { NewsSubmissionModel } from './models/NewsSubmission';
import { VideoSubmissionModel } from './models/VideoSubmission';
import { DailyTargetModel } from './models/DailyTarget';
import { ActivityLogModel } from './models/ActivityLog';
import { NotificationModel } from './models/Notification';
import { SystemSettingModel } from './models/SystemSetting';
import { UserRole } from '@newswork/shared';
import { ENV } from './config/env';

export async function seedDatabase(cleanAll = false) {
  if (cleanAll) {
    const isLocalMongoUri = /^mongodb:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?(?:\/|$)/i.test(ENV.MONGODB_URI);
    if (ENV.NODE_ENV === 'production' || !isLocalMongoUri) {
      throw new Error('Refusing destructive seed: cleanAll is allowed only for local MongoDB outside production.');
    }
  }

  console.log('[Seed] Initializing database baseline...');
  await connectDB();

  if (cleanAll) {
    await Promise.all([
      UserModel.deleteMany({ role: { $ne: UserRole.SUPER_ADMIN } }),
      NewsSubmissionModel.deleteMany({}),
      VideoSubmissionModel.deleteMany({}),
      DailyTargetModel.deleteMany({}),
      NotificationModel.deleteMany({}),
      ActivityLogModel.deleteMany({}),
    ]);
  }

  // 1. Create Departments if none exist
  const deptCount = await DepartmentModel.countDocuments();
  if (deptCount === 0) {
    await DepartmentModel.insertMany([
      { name: 'National News Desk', code: 'NAT', description: 'National and breaking news coverage', active: true },
      { name: 'Video & Social Multimedia', code: 'VID', description: 'Digital video broadcasting and social clips', active: true },
      { name: 'Special Reports Desk', code: 'REP', description: 'Investigative features and special reports', active: true },
    ]);
    console.log('[Seed] Real departments initialized.');
  }

  // 2. Create a Super Admin only when credentials are explicitly configured.
  const adminEmail = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  const adminPassword = process.env.SUPER_ADMIN_PASSWORD;
  if (Boolean(adminEmail) !== Boolean(adminPassword)) {
    throw new Error('Set both SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD to seed a Super Admin.');
  }
  if (adminEmail && adminPassword) {
    const existingAdmin = await UserModel.findOne({ email: adminEmail });
    if (!existingAdmin) {
      const salt = await bcrypt.genSalt(10);
      const passwordHash = await bcrypt.hash(adminPassword, salt);

      await UserModel.create({
        name: 'Super Admin',
        email: adminEmail,
        passwordHash,
        role: UserRole.SUPER_ADMIN,
        active: true,
      });
      console.log(`[Seed] Super Admin account created: ${adminEmail}`);
    }
  } else {
    console.warn('[Seed] Super Admin not created; configure SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD.');
  }

  // 3. Recognized Newspapers (Real Bangladeshi Portals)
  const npCount = await NewspaperModel.countDocuments();
  if (npCount === 0) {
    await NewspaperModel.insertMany([
      { name: 'Prothom Alo', websiteUrl: 'https://www.prothomalo.com', active: true, totalNewsCount: 0 },
      { name: 'The Daily Star', websiteUrl: 'https://www.thedailystar.net', active: true, totalNewsCount: 0 },
      { name: 'Dhaka Tribune', websiteUrl: 'https://www.dhakatribune.com', active: true, totalNewsCount: 0 },
      { name: 'Jugantor', websiteUrl: 'https://www.jugantor.com', active: true, totalNewsCount: 0 },
      { name: 'Kaler Kantho', websiteUrl: 'https://www.kalerkantho.com', active: true, totalNewsCount: 0 },
      { name: 'Samakal', websiteUrl: 'https://samakal.com', active: true, totalNewsCount: 0 },
      { name: 'The Business Standard', websiteUrl: 'https://www.tbsnews.net', active: true, totalNewsCount: 0 },
    ]);
    console.log('[Seed] Recognized newspapers initialized.');
  }

  // 4. Recognized Facebook Pages (Real Broadcast Channels)
  const fbCount = await FacebookPageModel.countDocuments();
  if (fbCount === 0) {
    await FacebookPageModel.insertMany([
      { name: 'Somoy TV', pageUrl: 'https://www.facebook.com/somoynews.tv', category: 'Broadcasting', active: true, totalVideosCount: 0 },
      { name: 'Jamuna TV', pageUrl: 'https://www.facebook.com/JamunaTelevision', category: 'Television', active: true, totalVideosCount: 0 },
      { name: 'Channel 24', pageUrl: 'https://www.facebook.com/channel24bd', category: 'Broadcasting', active: true, totalVideosCount: 0 },
      { name: 'DBC News', pageUrl: 'https://www.facebook.com/dbcnews.tv', category: 'Television', active: true, totalVideosCount: 0 },
      { name: 'News24 BD', pageUrl: 'https://www.facebook.com/news24bd.tv', category: 'News & Media', active: true, totalVideosCount: 0 },
      { name: 'ATN News', pageUrl: 'https://www.facebook.com/atnnewstv', category: 'News Agency', active: true, totalVideosCount: 0 },
    ]);
    console.log('[Seed] Recognized Facebook pages initialized.');
  }

  // 5. System Settings
  const settingsCount = await SystemSettingModel.countDocuments();
  if (settingsCount === 0) {
    await SystemSettingModel.insertMany([
      { key: 'defaultNewsTarget', value: 10, description: 'Default daily news target assigned to workers' },
      { key: 'defaultVideoTarget', value: 5, description: 'Default daily video upload target assigned to workers' },
      { key: 'timezone', value: 'Asia/Dhaka', description: 'Operational timezone for daily target calculations' },
      { key: 'autoApproval', value: true, description: 'Automatic instant approval of valid submissions' },
    ]);
    console.log('[Seed] System settings initialized.');
  }

  console.log('[Seed] Real database production baseline ready.');
}
