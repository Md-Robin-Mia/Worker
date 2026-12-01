import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { blockDeleteRequests } from '../middleware/block-delete-requests';
import { seedDatabase } from '../seed';

test('destructive seed mode is disabled before connecting to MongoDB', async () => {
  await assert.rejects(seedDatabase(true), /Destructive seed mode is disabled/);
});

test('DELETE API requests are rejected without reaching routes', async () => {
  const app = express();
  app.use(blockDeleteRequests);
  app.get('/users/:id', (_req, res) => res.sendStatus(204));
  const server = app.listen(0);
  try {
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.once('listening', resolve);
    });
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const url = `http://127.0.0.1:${address.port}/users/000000000000000000000001`;
    const response = await fetch(url, {
      method: 'DELETE',
    });

    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), {
      success: false,
      message: 'Data deletion is disabled to protect stored records.',
    });
    assert.equal((await fetch(url)).status, 204);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error?: Error) => (error ? reject(error) : resolve()));
    });
  }
});
