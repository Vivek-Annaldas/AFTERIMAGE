// Test-only: serves a built dist/ with the real Express app over an in-memory repo (for browser E2E).
import path from 'node:path';
import { createApp } from '../server/app.js';
import { createMemoryRepo } from './memoryRepo.js';
const dir = path.resolve(process.argv[2] || 'dist-e2e');
const port = Number(process.argv[3]) || 4100;
const app = createApp({ repo: createMemoryRepo(), config: { prod: false, jwtSecret: 'e2e-secret-0123456789-0123456789-0123456789', sessionDays: 30, clientOrigin: '', appUrl: `http://127.0.0.1:${port}`, smtp: null, rateLimit: 1000 }, staticDir: dir });
app.listen(port, '127.0.0.1', () => console.log('e2e server ready', port));
