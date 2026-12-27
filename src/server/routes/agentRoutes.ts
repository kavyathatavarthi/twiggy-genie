import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { runGenieAgent } from '../agent/genieAgent.js';

export const agentRouter = Router();

agentRouter.use(requireAuth);

const chatSchema = z.object({
  message: z.string().min(1).max(1000),
});

agentRouter.get('/history', async (req, res, next) => {
  try {
    const messages = await prisma.chatMessage.findMany({
      where: { userId: req.user!.id },
      orderBy: { createdAt: 'asc' },
      take: 100,
    });
    res.json({
      messages: messages.map((m) => ({
        id: m.id,
        role: m.role,
        content: m.content,
        traces: m.tracesJson ? JSON.parse(m.tracesJson) : [],
        meta: m.metaJson ? JSON.parse(m.metaJson) : null,
        createdAt: m.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    next(err);
  }
});

agentRouter.post('/chat', async (req, res, next) => {
  try {
    const { message } = chatSchema.parse(req.body);
    const userId = req.user!.id;

    await prisma.chatMessage.create({
      data: { userId, role: 'user', content: message },
    });

    const result = await runGenieAgent(userId, message);

    await prisma.chatMessage.create({
      data: {
        userId,
        role: 'assistant',
        content: result.reply,
        tracesJson: JSON.stringify(result.traces),
        metaJson: JSON.stringify({
          action: result.action,
          recommendedDishes: result.recommendedDishes,
          preview: result.preview,
          order: result.order,
          ...result.meta,
        }),
      },
    });

    res.json(result);
  } catch (err) {
    next(err);
  }
});

/**
 * SSE Streaming endpoint for polished chat UX (G1):
 * Streams tool execution traces followed by chunked assistant response tokens.
 */
agentRouter.post('/stream', async (req, res) => {
  try {
    const { message } = chatSchema.parse(req.body);
    const userId = req.user!.id;

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (event: string, data: unknown) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    sendEvent('status', { text: 'Thinking and checking your dietary & allergen profile...' });

    await prisma.chatMessage.create({
      data: { userId, role: 'user', content: message },
    });

    const result = await runGenieAgent(userId, message);

    // Emit each tool trace sequentially for clear live trace feedback
    for (const trace of result.traces) {
      sendEvent('tool_trace', trace);
    }

    // Stream reply in smooth chunks
    const words = result.reply.split(/(\s+)/);
    const chunkSize = 4;
    for (let i = 0; i < words.length; i += chunkSize) {
      sendEvent('token', { text: words.slice(i, i + chunkSize).join('') });
    }

    await prisma.chatMessage.create({
      data: {
        userId,
        role: 'assistant',
        content: result.reply,
        tracesJson: JSON.stringify(result.traces),
        metaJson: JSON.stringify({
          action: result.action,
          recommendedDishes: result.recommendedDishes,
          preview: result.preview,
          order: result.order,
          ...result.meta,
        }),
      },
    });

    sendEvent('done', result);
    res.end();
  } catch (err) {
    if (!res.headersSent) {
      res.status(400).json({ error: { code: 'STREAM_ERROR', message: err instanceof Error ? err.message : 'Error' } });
    } else {
      res.write(`event: error\ndata: ${JSON.stringify({ message: err instanceof Error ? err.message : 'Stream failed' })}\n\n`);
      res.end();
    }
  }
});

agentRouter.delete('/history', async (req, res, next) => {
  try {
    await prisma.chatMessage.deleteMany({ where: { userId: req.user!.id } });
    res.json({ cleared: true });
  } catch (err) {
    next(err);
  }
});

