import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApp } from '../src/server/app.js';
import { MongoStore } from '../src/server/store.js';

let appPromise: Promise<ReturnType<typeof createApp>> | null = null;

async function getApp(): Promise<ReturnType<typeof createApp>> {
  if (!process.env.MONGODB_URI) {
    throw new Error('MONGODB_URI environment variable is not configured on Vercel.');
  }
  if (!appPromise) {
    appPromise = (async () => {
      const store = new MongoStore(
        process.env.MONGODB_URI,
        process.env.MONGODB_DATABASE ?? 'skillpath',
      );
      await store.connect();
      return createApp(store);
    })();
  }
  return appPromise;
}

export default async function handler(
  req: IncomingMessage & { body?: unknown; _body?: boolean },
  res: ServerResponse,
): Promise<void> {
  try {
    const parsedUrl = new URL(req.url ?? '/', 'http://localhost');
    const subPath = parsedUrl.searchParams.get('__sp_path');
    if (subPath !== null) {
      parsedUrl.searchParams.delete('__sp_path');
      const qs = parsedUrl.searchParams.toString();
      req.url = `/api/${subPath}${qs ? `?${qs}` : ''}`;
    }

    if (req.body !== undefined) {
      req._body = true;
    }
    const app = await getApp();
    app(req, res);
  } catch (error) {
    appPromise = null;
    console.error(
      'SkillPath serverless initialization failed:',
      error instanceof Error ? error.name : 'Unknown error',
    );
    res.statusCode = 503;
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        ok: false,
        error: 'Backend database connection is unavailable.',
      }),
    );
  }
}
