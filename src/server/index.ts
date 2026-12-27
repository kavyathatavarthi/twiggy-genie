import 'dotenv/config';
import { config } from './config.js';
import { createApp } from './app.js';
import { startOrderSimulator, stopOrderSimulator } from './services/orderSimulator.js';
import { prisma } from './db.js';

const app = createApp();

const server = app.listen(config.port, () => {
  console.log(`Twiggy Genie server running at http://localhost:${config.port}`);
  console.log(`MCP Streamable HTTP endpoint: http://localhost:${config.port}/mcp`);
  startOrderSimulator();
});

const shutdown = async () => {
  stopOrderSimulator();
  server.close();
  await prisma.$disconnect();
  process.exit(0);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

