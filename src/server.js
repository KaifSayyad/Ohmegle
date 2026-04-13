'use strict';

const { WebSocketServer } = require('ws');
const { createServer } = require('http');
const { randomUUID } = require('crypto');

const { buildMetricsPayload } = require('./analytics');
const onJoin = require('./handlers/onJoin');
const onMessage = require('./handlers/onMessage');
const onNext = require('./handlers/onNext');
const onDisconnect = require('./handlers/onDisconnect');

const PORT = parseInt(process.env.PORT || '3000', 10);

// Map of socketId → { ws, partnerId, mode, lat, lon }
const clients = new Map();

const httpServer = createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://localhost');

  if (url.pathname === '/metrics') {
    try {
      const body = await buildMetricsPayload();
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end(body);
    } catch (err) {
      console.error('[Metrics] failed to build payload', err);
      res.writeHead(500, { 'Content-Type': 'text/plain' });
      res.end('metrics_error 1\n');
    }
    return;
  }

  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('Ohmegle backend is running.\n');
});

const wss = new WebSocketServer({ server: httpServer, path: '/chat' });

wss.on('connection', (ws) => {
  const socketId = randomUUID();
  clients.set(socketId, {
    ws,
    partnerId: null,
    mode: null,
    lat: null,
    lon: null,
    queueJoinedAt: null,
    lastMatchedAt: null
  });

  console.log(`[WS] connected: ${socketId}`);

  ws.on('message', async (raw) => {
    let data;
    try {
      data = JSON.parse(raw.toString());
    } catch {
      ws.send(JSON.stringify({ type: 'error', message: 'Invalid JSON.' }));
      return;
    }

    switch (data.type) {
      case 'join':
        await onJoin(socketId, data, clients);
        break;

      case 'message':
        onMessage(socketId, data, clients);
        break;

      case 'next':
        await onNext(socketId, clients);
        break;

      default:
        ws.send(JSON.stringify({ type: 'error', message: `Unknown message type: ${data.type}` }));
    }
  });

  ws.on('close', async () => {
    console.log(`[WS] disconnected: ${socketId}`);
    await onDisconnect(socketId, clients);
  });

  ws.on('error', (err) => {
    console.error(`[WS] error on ${socketId}:`, err);
  });
});

httpServer.listen(PORT, () => {
  console.log(`[Server] listening on port ${PORT}`);
});
