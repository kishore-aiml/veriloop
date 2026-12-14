import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import type { RunRecord, StreamEvent } from './src/shared/types.ts';
import { validateExecutionRequest } from './src/shared/engine.ts';
import { executeSelfImprovementPipeline, GEMINI_MODEL } from './src/server/geminiPipeline.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MAX_STORED_RUNS = 50;
const runHistoryStore: RunRecord[] = [];

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      model: GEMINI_MODEL,
      apiKeyConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      storedRuns: runHistoryStore.length,
    });
  });

  app.get('/api/runs', (_req, res) => {
    res.json({ runs: runHistoryStore });
  });

  app.delete('/api/runs', (_req, res) => {
    runHistoryStore.length = 0;
    res.json({ ok: true });
  });

  app.post('/api/execute/stream', async (req, res) => {
    const validated = validateExecutionRequest(req.body);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const abortController = new AbortController();
    let streamClosed = false;

    res.on('close', () => {
      if (!res.writableEnded) {
        streamClosed = true;
        abortController.abort();
      }
    });

    const emit = (event: StreamEvent) => {
      if (streamClosed || res.writableEnded) return;
      res.write(`data: ${JSON.stringify(event)}\n\n`);
    };

    const keepAliveTimer = setInterval(() => {
      if (!streamClosed && !res.writableEnded) {
        res.write(': keep-alive\n\n');
      }
    }, 8000);

    try {
      const completedRun = await executeSelfImprovementPipeline(
        validated.value,
        emit,
        abortController.signal,
      );
      runHistoryStore.unshift(completedRun);
      if (runHistoryStore.length > MAX_STORED_RUNS) {
        runHistoryStore.length = MAX_STORED_RUNS;
      }
    } catch (err) {
      if (!abortController.signal.aborted) {
        const message =
          err instanceof Error
            ? err.message
            : 'Unexpected error while executing evaluation pipeline.';
        emit({
          type: 'run_error',
          error: message,
        });
      }
    } finally {
      clearInterval(keepAliveTimer);
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  const isProduction = process.env.NODE_ENV === 'production';
  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`VeriLoop server running on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start VeriLoop server:', err);
  process.exit(1);
});
