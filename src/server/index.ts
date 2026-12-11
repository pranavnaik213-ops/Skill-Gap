import fs from 'node:fs';
import path from 'node:path';
import { createApp, verifyStoredResources } from './app.js';
import { MongoStore } from './store.js';

for (const envFile of ['.env.local', '.env']) {
  const fullPath = path.resolve(process.cwd(), envFile);
  if (fs.existsSync(fullPath) && typeof process.loadEnvFile === 'function') {
    process.loadEnvFile(fullPath);
  }
}

const PORT = Number(process.env.PORT ?? 3001);

async function startServer(): Promise<void> {
  const store = new MongoStore();
  await store.connect();
  const app = createApp(store);
  const server = app.listen(PORT, () => {
    console.log(`SkillPath API server listening on http://localhost:${PORT}`);
    void verifyStoredResources(store).catch((error) => {
      console.error('Initial resource verification failed:', error);
    });
  });

  const verificationTimer = setInterval(() => {
    void verifyStoredResources(store).catch((error) => {
      console.error('Scheduled resource verification failed:', error);
    });
  }, 24 * 60 * 60 * 1000);
  verificationTimer.unref();

  const shutdown = () => {
    clearInterval(verificationTimer);
    server.close(() => {
      void store.close().catch((error) => {
        console.error('Failed to close MongoDB connection:', error);
        process.exitCode = 1;
      });
    });
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

void startServer().catch((error) => {
  console.error('Could not start SkillPath because MongoDB is unavailable or uninitialized:', error);
  process.exitCode = 1;
});
