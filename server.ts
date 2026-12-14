import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import type { RunRecord, StreamEvent } from './src/shared/types.ts';
import { validateExecutionRequest, type ValidatedExecutionInput } from './src/shared/engine.ts';
import {
  executeSelfImprovementPipeline,
  formatGeminiError,
  GEMINI_MODEL,
  type PipelineExecutionOptions,
} from './src/server/geminiPipeline.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MAX_STORED_RUNS = 50;
const DEFAULT_MAX_CONCURRENT_RUNS = 3;

export interface CreateAppOptions {
  skipVite?: boolean;
  adminToken?: string;
  maxConcurrentRuns?: number;
  apiRateLimit?: { windowMs: number; maxRequests: number };
  executeRateLimit?: { windowMs: number; maxRequests: number };
  pipelineExecutor?: (
    input: ValidatedExecutionInput,
    emit: (event: StreamEvent) => void,
    signal?: AbortSignal,
    options?: PipelineExecutionOptions,
  ) => Promise<RunRecord>;
}

function getClientIp(req: Request): string {
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

function isLoopbackIp(ip: string): boolean {
  return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
}

function isCrossSiteRequest(req: Request): boolean {
  const secFetchSite = req.get('sec-fetch-site');
  if (secFetchSite && secFetchSite.toLowerCase() === 'cross-site') {
    return true;
  }
  const origin = req.get('origin');
  const host = req.get('host');
  if (origin && host) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      if (originHost !== host.toLowerCase()) {
        return true;
      }
    } catch {
      return true;
    }
  }
  return false;
}

function timingSafeMatches(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function createRateLimiter(options: { windowMs: number; maxRequests: number; message: string }) {
  const hits = new Map<string, number[]>();

  return (req: Request, res: Response, next: NextFunction) => {
    const key = getClientIp(req);
    const now = Date.now();
    const cutoff = now - options.windowMs;
    const recent = (hits.get(key) ?? []).filter((ts) => ts > cutoff);

    if (recent.length >= options.maxRequests) {
      const oldest = recent[0];
      const retryAfterSec = Math.max(1, Math.ceil((oldest + options.windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({ error: options.message });
      return;
    }

    recent.push(now);
    hits.set(key, recent);

    if (hits.size > 1000) {
      for (const [k, timestamps] of hits) {
        if (timestamps.every((ts) => ts <= cutoff)) {
          hits.delete(k);
        }
      }
    }

    next();
  };
}

export async function createApp(options: CreateAppOptions = {}) {
  const app = express();
  const runHistoryStore: RunRecord[] = [];
  let activeRuns = 0;

  const maxConcurrentRuns = options.maxConcurrentRuns ?? DEFAULT_MAX_CONCURRENT_RUNS;
  const adminToken = (options.adminToken ?? process.env.VERILOOP_ADMIN_TOKEN ?? '').trim();
  const pipelineExecutor = options.pipelineExecutor ?? executeSelfImprovementPipeline;

  app.disable('x-powered-by');

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });

  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  const apiLimiter = createRateLimiter({
    windowMs: options.apiRateLimit?.windowMs ?? 60_000,
    maxRequests: options.apiRateLimit?.maxRequests ?? 120,
    message: 'Too many API requests from this client. Please slow down and retry shortly.',
  });

  const executeLimiter = createRateLimiter({
    windowMs: options.executeRateLimit?.windowMs ?? 60_000,
    maxRequests: options.executeRateLimit?.maxRequests ?? 12,
    message: 'Execution rate limit reached. Wait a minute before starting another evaluation run.',
  });

  app.use('/api', apiLimiter);
  app.use('/api', express.json({ limit: '64kb' }));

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

  app.delete('/api/runs', (req, res) => {
    if (isCrossSiteRequest(req)) {
      res.status(403).json({ error: 'Cross-origin history deletion is forbidden.' });
      return;
    }

    if (adminToken) {
      const authHeader = req.get('authorization') ?? '';
      const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      const headerToken = (req.get('x-admin-token') ?? '').trim();
      const provided = bearer || headerToken;
      if (!provided || !timingSafeMatches(provided, adminToken)) {
        res.status(401).json({ error: 'Unauthorized: valid admin token required to clear history.' });
        return;
      }
    } else if (!isLoopbackIp(getClientIp(req))) {
      res.status(403).json({
        error: 'History deletion from non-local clients requires VERILOOP_ADMIN_TOKEN.',
      });
      return;
    }

    runHistoryStore.length = 0;
    res.json({ ok: true });
  });

  app.post('/api/execute/stream', (req, res, next) => {
    if (isCrossSiteRequest(req)) {
      res.status(403).json({ error: 'Cross-origin execution requests are forbidden.' });
      return;
    }
    next();
  }, executeLimiter, async (req, res) => {

    const validated = validateExecutionRequest(req.body);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }

    if (activeRuns >= maxConcurrentRuns) {
      res.status(429).json({
        error: `Server is currently running ${activeRuns} concurrent evaluations (limit ${maxConcurrentRuns}). Please wait for one to finish.`,
      });
      return;
    }

    activeRuns += 1;

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const abortController = new AbortController();
    let streamClosed = false;

    const handleDisconnect = () => {
      if (!res.writableEnded && !streamClosed) {
        streamClosed = true;
        abortController.abort();
      }
    };

    req.on('aborted', handleDisconnect);
    res.on('close', handleDisconnect);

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
      const completedRun = await pipelineExecutor(
        validated.value,
        emit,
        abortController.signal,
      );
      runHistoryStore.unshift(completedRun);
      if (runHistoryStore.length > MAX_STORED_RUNS) {
        runHistoryStore.length = MAX_STORED_RUNS;
      }
    } catch (err) {
      if (!abortController.signal.aborted && !streamClosed) {
        const message = formatGeminiError(err);
        emit({
          type: 'run_error',
          error: message,
        });
      }
    } finally {
      activeRuns = Math.max(0, activeRuns - 1);
      clearInterval(keepAliveTimer);
      req.off('aborted', handleDisconnect);
      res.off('close', handleDisconnect);
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  if (!options.skipVite) {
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
  }

  // Centralized error handler so malformed JSON or body-too-large errors never leak stack traces
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (res.headersSent) {
      return;
    }
    const status =
      typeof (err as { status?: unknown })?.status === 'number'
        ? ((err as { status: number }).status)
        : typeof (err as { statusCode?: unknown })?.statusCode === 'number'
          ? ((err as { statusCode: number }).statusCode)
          : 500;
    const type = (err as { type?: unknown })?.type;
    if (type === 'entity.too.large' || status === 413) {
      res.status(413).json({ error: 'Request payload exceeds the 64 KB size limit.' });
      return;
    }
    if (err instanceof SyntaxError && status === 400) {
      res.status(400).json({ error: 'Malformed JSON request body.' });
      return;
    }
    res.status(status >= 400 && status < 600 ? status : 500).json({
      error: status >= 500 ? 'Internal server error.' : formatGeminiError(err),
    });
  });

  return app;
}

export function resolveServerConfig(env: NodeJS.ProcessEnv = process.env): {
  host: string;
  port: number;
} {
  const parsedPort = Number(env.PORT);
  const port =
    Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort <= 65535
      ? parsedPort
      : 3000;
  const host = (env.HOST ?? '').trim() || '127.0.0.1';
  return { host, port };
}

async function startServer() {
  const app = await createApp();
  const { host, port } = resolveServerConfig();
  app.listen(port, host, () => {
    console.log(`VeriLoop server running on http://${host}:${port}`);
  });
}

const isMainModule = Boolean(
  process.argv[1] &&
    (process.platform === 'win32'
      ? path.resolve(process.argv[1]).toLowerCase() === __filename.toLowerCase()
      : path.resolve(process.argv[1]) === __filename),
);

if (isMainModule) {
  startServer().catch((err) => {
    console.error('Failed to start VeriLoop server:', err);
    process.exit(1);
  });
}
