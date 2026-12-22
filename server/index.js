import dns from "node:dns";
dns.setServers(["8.8.8.8", "8.8.4.4"]);
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.js';
import { connectMongo, createMongoRepo } from './mongoRepo.js';
import { createMailer } from './mailer.js';
import { createApp } from './app.js';
//comments
const config = loadConfig();
const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist');

try { await connectMongo(config.mongoUri); }
catch (e) {
  console.error(`\nCould not connect to MongoDB: ${e.message}\nSee README.md > MongoDB setup.\n`);
  if (e.reason?.servers) {
    for (const [host, server] of e.reason.servers) {
      console.error('Server:', host);
      console.error('Network error:', server.error?.message);
      console.error('Underlying cause:', server.error?.cause?.message);
    }
  }
  process.exit(1);
}

const app = createApp({ repo: createMongoRepo(), config, mailer: createMailer(config.smtp), staticDir: dist });
app.listen(config.port, () => console.log(`AFTERIMAGE server on ${config.appUrl} (api at /api, game from dist/)`));
