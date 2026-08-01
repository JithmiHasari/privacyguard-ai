import { Queue, Worker, type Job } from 'bullmq';
import { config } from '../../config/index.js';
import { getRedis } from '../cache/redisCache.js';
import type { ScanJobData } from '../../types/index.js';
import { logger } from '../../utils/logger.js';

const QUEUE_NAME = 'privacy-scan';

let scanQueue: Queue<ScanJobData> | null = null;

export function getScanQueue(): Queue<ScanJobData> {
  if (!scanQueue) {
    scanQueue = new Queue<ScanJobData>(QUEUE_NAME, {
      connection: getRedis(),
      defaultJobOptions: {
        attempts: 2,
        backoff: { type: 'exponential', delay: 5000 },
        removeOnComplete: { count: 100 },
        removeOnFail: { count: 50 },
      },
    });
  }
  return scanQueue;
}

export async function enqueueScan(data: ScanJobData): Promise<string> {
  const queue = getScanQueue();
  const job = await queue.add('scan', data, { jobId: data.scanId });
  logger.info({ scanId: data.scanId, jobId: job.id }, 'Scan enqueued');
  return job.id!;
}

export function createScanWorker(
  processor: (job: Job<ScanJobData>) => Promise<void>
): Worker<ScanJobData> {
  return new Worker<ScanJobData>(QUEUE_NAME, processor, {
    connection: getRedis(),
    // Process one website at a time so a completed/failed scan cleanly
    // releases the worker for the next queued scan.
    concurrency: 1,
    limiter: { max: 5, duration: 60000 },
  });
}

export async function closeScanQueue(): Promise<void> {
  if (!scanQueue) return;
  await scanQueue.close();
  scanQueue = null;
}
