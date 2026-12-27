import { Router } from 'express';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { requireAuth } from '../middleware/auth.js';
import { createTwiggyMcpServer } from './mcpServer.js';

export const mcpRouter = Router();

// Every MCP request must carry a valid Bearer token; user identity is derived solely from it.
mcpRouter.use(requireAuth);

mcpRouter.post('/', async (req, res) => {
  const user = req.user!;
  const server = createTwiggyMcpServer(user.id);
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined, // Stateless mode: reliable across scaled & concurrent clients
  });

  res.on('close', () => {
    transport.close().catch(() => {});
    server.close().catch(() => {});
  });

  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: '2.0',
        error: {
          code: -32603,
          message: err instanceof Error ? err.message : 'Internal MCP server error',
        },
        id: null,
      });
    }
  }
});

mcpRouter.get('/', (_req, res) => {
  res.status(405).json({
    jsonrpc: '2.0',
    error: {
      code: -32000,
      message: 'Method not allowed. Use POST /mcp for Streamable HTTP MCP requests.',
    },
    id: null,
  });
});

mcpRouter.delete('/', (_req, res) => {
  res.status(405).json({
    jsonrpc: '2.0',
    error: {
      code: -32000,
      message: 'Stateless MCP endpoint does not support DELETE session teardown.',
    },
    id: null,
  });
});

