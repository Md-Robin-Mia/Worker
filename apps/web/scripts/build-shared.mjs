import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const sharedTsconfig = path.resolve(__dirname, '../../../packages/shared/tsconfig.json');

if (fs.existsSync(sharedTsconfig)) {
  const require = createRequire(import.meta.url);
  const tscPath = require.resolve('typescript/bin/tsc');
  execFileSync(process.execPath, [tscPath, '-p', sharedTsconfig], {
    stdio: 'inherit',
  });
}
