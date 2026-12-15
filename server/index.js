import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.js';
import { connectMongo, createMongoRepo } from './mongoRepo.js';
import { createMailer } from './mailer.js';
import { createApp } from './app.js';

const config = loadConfig();
const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist');

try {
    await connectMongo(config.mongoUri);
} catch (e) {
    console.error('MongoDB connection error:', e);
    console.error('Error cause:', e.cause);
    console.error('Connection reason:', e.reason);
    process.exit(1);
}

const app = createApp({ repo: createMongoRepo(), config, mailer: createMailer(config.smtp), staticDir: dist });
app.listen(config.port, () => console.log(`AFTERIMAGE server on ${config.appUrl} (api at /api, game from dist/)`));
