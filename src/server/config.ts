import 'dotenv/config';
import crypto from 'crypto';

const fallbackSecret = crypto.randomBytes(32).toString('hex');

export const config = {
  port: Number(process.env.PORT) || 3001,
  nodeEnv: process.env.NODE_ENV || 'development',
  corsOrigins: (process.env.CORS_ORIGIN || 'http://localhost:5173,http://localhost:3001')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  databaseUrl: process.env.DATABASE_URL || 'file:./data/twiggy.db',
  jwtSecret: process.env.JWT_SECRET || (process.env.NODE_ENV === 'production' ? fallbackSecret : 'twiggy-genie-dev-secret-change-in-prod-2026'),
  tokenTtlHours: Number(process.env.TOKEN_TTL_HOURS) || 24,
  confirmationTtlSeconds: Number(process.env.CONFIRMATION_TTL_SECONDS) || 600,
  reauthThresholdInr: Number(process.env.REAUTH_THRESHOLD_INR) || 2000,
  orderSimIntervalMs: Number(process.env.ORDER_SIM_INTERVAL_MS) || 15000,
  llmProvider: process.env.LLM_PROVIDER || 'auto',
  openaiApiKey: process.env.OPENAI_API_KEY || '',
  openaiModel: process.env.OPENAI_MODEL || 'gpt-4o-mini',
  groqApiKey: process.env.GROQ_API_KEY || '',
  groqModel: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile',
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-2.0-flash',
};

