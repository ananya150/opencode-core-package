import { createUsageLoggerMiddleware } from "ai-sdk-usage-insights-bun";

export const loggerMiddleware = createUsageLoggerMiddleware({
    dirPath: '/Users/notacoder/ai/coding-agents/opencode-self-implementation/.db',
    fileName: 'llm-usage.db'
  });