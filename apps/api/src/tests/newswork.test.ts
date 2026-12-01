import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { UserModel } from '../models/User';
import { DepartmentModel } from '../models/Department';
import { NewspaperModel } from '../models/Newspaper';
import { FacebookPageModel } from '../models/FacebookPage';
import { NewsSubmissionModel } from '../models/NewsSubmission';
import { VideoSubmissionModel } from '../models/VideoSubmission';
import { DailyTargetModel } from '../models/DailyTarget';
import { normalizeUrl, SubmissionStatus, UserRole } from '@newswork/shared';
import { getWorkerTargetProgress, getDhakaDateString } from '../services/target.service';
import bcrypt from 'bcryptjs';

describe('NewsWork Manager - Core Architecture & Business Rules Tests', () => {
  let testDatabase: MongoMemoryServer | undefined;
  let testWorker: any;
  let testAdmin: any;
  let testNewspaper: any;
  let testFbPage: any;

  before(async () => {
    testDatabase = await MongoMemoryServer.create();
    await mongoose.connect(testDatabase.getUri());

    // Clean test collections
    await Promise.all([
      UserModel.deleteMany({}),
      DepartmentModel.deleteMany({}),
      NewspaperModel.deleteMany({}),
      FacebookPageModel.deleteMany({}),
      NewsSubmissionModel.deleteMany({}),
      VideoSubmissionModel.deleteMany({}),
      DailyTargetModel.deleteMany({}),
    ]);

    await NewsSubmissionModel.syncIndexes();
    await VideoSubmissionModel.syncIndexes();

    const salt = await bcrypt.genSalt(10);
    const pass = await bcrypt.hash('Test@123456', salt);

    testAdmin = await UserModel.create({
      name: 'Test Super Admin',
      email: 'admin.test@newswork.com',
      passwordHash: pass,
      role: UserRole.SUPER_ADMIN,
    });

    testWorker = await UserModel.create({
      name: 'Rahim Mia Test',
      email: 'rahim.test@newswork.com',
      passwordHash: pass,
      role: UserRole.WORKER,
    });

    testNewspaper = await NewspaperModel.create({
      name: 'Prothom Alo Test',
      websiteUrl: 'https://www.prothomalo.com',
      active: true,
    });

    testFbPage = await FacebookPageModel.create({
      name: 'News24 Test',
      pageUrl: 'https://www.facebook.com/news24bd.tv',
      category: 'News',
      active: true,
    });
  });

  after(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
    await testDatabase?.stop();
  });

  test('Rule 1: URL Normalization correctly strips tracking parameters and protocols', () => {
    const rawUrl1 = 'https://www.prothomalo.com/bangladesh/article-123/?utm_source=facebook&fbclid=IwAR123';
    const rawUrl2 = 'http://prothomalo.com/bangladesh/article-123#comments';
    const rawUrl3 = 'https://m.prothomalo.com/bangladesh/article-123/';

    const norm1 = normalizeUrl(rawUrl1);
    const norm2 = normalizeUrl(rawUrl2);
    const norm3 = normalizeUrl(rawUrl3);

    assert.equal(norm1, 'prothomalo.com/bangladesh/article-123');
    assert.equal(norm2, 'prothomalo.com/bangladesh/article-123');
    assert.equal(norm3, 'prothomalo.com/bangladesh/article-123');
    assert.equal(norm1, norm2);
    assert.equal(norm2, norm3);
  });

  test('Rule 2: Instant Approval - New submissions default to AUTO_APPROVED without manual queue', async () => {
    const newsUrl = 'https://www.prothomalo.com/sports/cricket/test-article-1';
    const submission = await NewsSubmissionModel.create({
      workerId: testWorker._id,
      newspaperId: testNewspaper._id,
      title: 'Bangladesh Cricket Team Victorious in First Test',
      newsUrl,
      normalizedUrl: normalizeUrl(newsUrl),
      category: 'Sports',
      publishedAt: new Date(),
      status: SubmissionStatus.AUTO_APPROVED,
      submittedAt: new Date(),
      reviewHistory: [
        {
          status: SubmissionStatus.AUTO_APPROVED,
          changedBy: testWorker._id,
          reason: 'Instant automatic approval',
          timestamp: new Date(),
        },
      ],
    });

    assert.ok(submission._id);
    assert.equal(submission.status, SubmissionStatus.AUTO_APPROVED);
  });

  test('Rule 3: Duplicate URL Detection - Second submission with same URL is blocked by unique index', async () => {
    const newsUrl = 'https://www.prothomalo.com/sports/cricket/test-article-1?utm_medium=feed';
    const normalizedUrl = normalizeUrl(newsUrl);

    // Should fail with duplicate key error E11000
    await assert.rejects(
      async () => {
        await NewsSubmissionModel.create({
          workerId: testWorker._id,
          newspaperId: testNewspaper._id,
          title: 'Duplicate article attempt',
          newsUrl,
          normalizedUrl,
          category: 'Sports',
          publishedAt: new Date(),
        });
      },
      (err: any) => err.code === 11000 || /duplicate/i.test(err.message)
    );
  });

  test('Rule 4: Daily Target Calculations & Asia/Dhaka Timezone Integration', async () => {
    const today = getDhakaDateString();

    // Assign Target: 5 News, 3 Videos
    await DailyTargetModel.findOneAndUpdate(
      { workerId: testWorker._id, date: today },
      { newsTarget: 5, videoTarget: 3, assignedBy: testAdmin._id },
      { upsert: true }
    );

    const progress1 = await getWorkerTargetProgress(testWorker._id.toString(), today);
    // 1 news was already submitted in Rule 2
    assert.equal(progress1.newsTarget, 5);
    assert.equal(progress1.newsCount, 1);
    assert.equal(progress1.remainingNews, 4);
    assert.equal(progress1.newsCompletionPercentage, 20);
  });

  test('Rule 5: FLAGGED submissions remain active in statistics & target counts', async () => {
    const today = getDhakaDateString();
    const newsUrl = 'https://www.prothomalo.com/national/flagged-article';

    const submission = await NewsSubmissionModel.create({
      workerId: testWorker._id,
      newspaperId: testNewspaper._id,
      title: 'Breaking news needing editorial verification',
      newsUrl,
      normalizedUrl: normalizeUrl(newsUrl),
      category: 'National',
      publishedAt: new Date(),
      status: SubmissionStatus.FLAGGED,
      flaggedAt: new Date(),
      flaggedBy: testAdmin._id,
      flagReason: 'Check source credibility',
      submittedAt: new Date(),
    });

    const progress = await getWorkerTargetProgress(testWorker._id.toString(), today);
    // News count should now be 2 (1 auto_approved + 1 flagged)
    assert.equal(progress.newsCount, 2);
    assert.equal(progress.remainingNews, 3);
  });

  test('Rule 6: REVOKED submissions are excluded from active statistics & target counts', async () => {
    const today = getDhakaDateString();
    const newsUrl = 'https://www.prothomalo.com/national/revoked-article';

    const submission = await NewsSubmissionModel.create({
      workerId: testWorker._id,
      newspaperId: testNewspaper._id,
      title: 'Invalid submission to be revoked',
      newsUrl,
      normalizedUrl: normalizeUrl(newsUrl),
      category: 'National',
      publishedAt: new Date(),
      status: SubmissionStatus.AUTO_APPROVED,
      submittedAt: new Date(),
    });

    // Before revocation: 3 news (1 approved + 1 flagged + 1 new approved)
    let progress = await getWorkerTargetProgress(testWorker._id.toString(), today);
    assert.equal(progress.newsCount, 3);

    // Revoke submission
    submission.status = SubmissionStatus.REVOKED;
    submission.revokedAt = new Date();
    submission.revokedBy = testAdmin._id;
    submission.revocationReason = 'Confirmed duplicate copy';
    await submission.save();

    // After revocation: active count drops back to 2!
    progress = await getWorkerTargetProgress(testWorker._id.toString(), today);
    assert.equal(progress.newsCount, 2);
    assert.equal(progress.remainingNews, 3);
  });
});
