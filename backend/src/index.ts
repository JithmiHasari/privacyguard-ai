import Fastify from 'fastify';
import cors from '@fastify/cors';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import { config } from './config/index.js';
import { logger } from './utils/logger.js';
import { scanRoutes } from './api/scanRoutes.js';
import { getRedis } from './services/cache/redisCache.js';
import { prisma } from './database/client.js';

const app = Fastify({
  logger: false,
  requestTimeout: 30000,
});

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`Dependency check timed out after ${timeoutMs}ms`)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function start(): Promise<void> {
  await app.register(cors, {
    origin: config.CORS_ORIGIN.split(',').map((o) => o.trim()),
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  });

  await app.register(swagger, {
    openapi: {
      info: {
        title: 'PrivacyGuard AI API',
        description: 'Website Privacy Risk Assessment Platform API',
        version: '1.0.0',
      },
      tags: [
        { name: 'Scan', description: 'Website scan operations' },
        { name: 'Report', description: 'Risk assessment reports' },
      ],
    },
  });

  await app.register(swaggerUi, {
    routePrefix: '/docs',
  });

  app.get('/health', async () => {
    let redisOk = false;
    try {
      const redis = getRedis();
      await withTimeout(redis.ping(), 3000);
      redisOk = true;
    } catch {
      redisOk = false;
    }

    return {
      status: 'ok',
      service: 'PrivacyGuard AI',
      version: '1.0.0',
      redis: redisOk ? 'connected' : 'disconnected',
      timestamp: new Date().toISOString(),
    };
  });

  app.get('/ready', async (_request, reply) => {
    let database = false;
    let redis = false;

    try {
      await withTimeout(prisma.$queryRaw`SELECT 1`, 5000);
      database = true;
    } catch (error) {
      logger.warn({ err: error }, 'Readiness database check failed');
    }

    try {
      await withTimeout(getRedis().ping(), 3000);
      redis = true;
    } catch (error) {
      logger.warn({ err: error }, 'Readiness Redis check failed');
    }

    const aiProvider = Boolean(config.GROQ_API_KEY || config.GEMINI_API_KEY);
    const ready = database && redis && aiProvider;
    return reply.status(ready ? 200 : 503).send({
      status: ready ? 'ready' : 'not_ready',
      dependencies: { database, redis, aiProvider },
      timestamp: new Date().toISOString(),
    });
  });

  await app.register(scanRoutes);

  app.setErrorHandler((error, _request, reply) => {
    logger.error({ err: error }, 'Request error');
    const err = error as any;
    reply.status(err.statusCode || 500).send({
      error: err.message || 'Internal server error',
    });
  });

  await app.listen({ port: config.PORT, host: '0.0.0.0' });
  logger.info(`PrivacyGuard AI API running on http://localhost:${config.PORT}`);
  logger.info(`API docs available at http://localhost:${config.PORT}/docs`);

  // Pre-warm RAG Vector Store in background
  import('./services/rag/vectorStore.js')
    .then(({ ingestKnowledgeBase }) => ingestKnowledgeBase())
    .then((count) => logger.info({ vectorDocs: count }, 'RAG Vector Store pre-warmed & active'))
    .catch((err) => logger.warn({ err }, 'RAG Vector Store pre-warming skipped'));
}


start().catch((err) => {
  logger.error({ err }, 'Failed to start server');
  process.exit(1);
});

process.on('SIGTERM', async () => {
  await app.close();
  await prisma.$disconnect();
  process.exit(0);
});

process.on('SIGINT', async () => {
  await app.close();
  await prisma.$disconnect();
  process.exit(0);
});
