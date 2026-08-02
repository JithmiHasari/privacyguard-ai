import { config as dotenvConfig } from 'dotenv';
import { z } from 'zod';

dotenvConfig();

const envSchema = z.object({
  PORT: z.coerce.number().default(3001),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  LOG_LEVEL: z.string().default('info'),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  GROQ_API_KEY: z.string().optional(),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default('gemini-flash-latest'),
  GROQ_MODEL: z.string().default('llama-3.1-8b-instant'),
  GROQ_GUARD_MODEL: z.string().default('meta-llama/llama-prompt-guard-2-22m'),
  GROQ_ANALYSIS_MODEL: z.string().default('qwen/qwen3-6-27b'),
  MAX_CRAWL_DEPTH: z.coerce.number().default(2),
  MAX_CRAWL_PAGES: z.coerce.number().default(50),
  SCAN_TIMEOUT_MS: z.coerce.number().default(300000),
  CORS_ORIGIN: z.string().default('http://localhost:5173,http://localhost:5174,chrome-extension://*,moz-extension://*'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment variables:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const config = parsed.data;
