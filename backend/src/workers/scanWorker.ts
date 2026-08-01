import { createScanWorker, closeScanQueue } from '../services/queue/scanQueue.js';
import { scanService } from '../services/scanService.js';
import { logger } from '../utils/logger.js';
import { closeBrowser } from '../services/crawler/browserCrawler.js';
import { prisma } from '../database/client.js';
import { ScanStatus } from '@prisma/client';
import type { ScanJobData } from '../types/index.js';

const worker = createScanWorker(async (job) => {
  const { scanId, url, websiteId } = job.data;
  logger.info({ scanId, url, jobId: job.id }, 'Processing scan job');
  try {
    await scanService.executeScan(scanId, url, websiteId);
  } catch (err) {
    const attempts = job.opts.attempts ?? 1;
    const isFinalAttempt = job.attemptsMade + 1 >= attempts;
    if (isFinalAttempt) {
      const message = err instanceof Error ? err.message : 'Unknown scan error';
      try {
        await prisma.scan.update({
          where: { id: scanId },
          data: {
            status: ScanStatus.FAILED,
            error: message.slice(0, 2000),
            progressMsg: `Scan failed: ${message.slice(0, 300)}`,
            completedAt: new Date(),
          },
        });
      } catch (updateError) {
        logger.error({ scanId, err: updateError }, 'Could not persist terminal scan failure');
      }
    } else {
      logger.warn({ scanId, attempt: job.attemptsMade + 1, attempts }, 'Scan failed; BullMQ will retry');
    }
    throw err;
  }
});

worker.on('completed', (job) => {
  logger.info({ jobId: job.id, scanId: job.data.scanId }, 'Scan job completed');
});

worker.on('failed', (job, err) => {
  logger.error({ jobId: job?.id, scanId: job?.data.scanId, err }, 'Scan job failed');
});

worker.on('error', (err) => {
  logger.error({ err }, 'Worker error');
});

process.on('SIGTERM', async () => {
  logger.info('Shutting down worker...');
  await worker.close();
  await closeScanQueue();
  await closeBrowser();
  await prisma.$disconnect();
  process.exit(0);
});

process.on('SIGINT', async () => {
  logger.info('Shutting down worker...');
  await worker.close();
  await closeScanQueue();
  await closeBrowser();
  await prisma.$disconnect();
  process.exit(0);
});

logger.info('Scan worker started');
