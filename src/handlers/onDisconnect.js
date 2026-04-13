'use strict';

const { removeFromProximityQueue } = require('../matchmaking/proximity');
const { removeFromGlobalQueue } = require('../matchmaking/global');
const { requeueForNext } = require('./onNext');
const { recordDisconnect } = require('../analytics');

/**
 * Clean up when a WebSocket connection closes.
 *
 * @param {string} socketId
 * @param {Map}    clients
 */
async function onDisconnect(socketId, clients) {
  const client = clients.get(socketId);
  if (!client) return;

  const matchDurationMs = client.lastMatchedAt ? Date.now() - client.lastMatchedAt : undefined;
  recordDisconnect(socketId, client.partnerId, client.mode, { matchDurationMs });

  // Notify partner
  if (client.partnerId) {
    const partner = clients.get(client.partnerId);
    if (partner) {
      partner.partnerId = null;
      partner.ws.send(JSON.stringify({ type: 'partner_disconnected' }));
      await requeueForNext(client.partnerId, clients);
    }
  }

  // Remove from any pending queue
  if (client.mode === 'proximity' && client.lat != null && client.lon != null) {
    await removeFromProximityQueue(socketId, client.lat, client.lon);
  } else {
    await removeFromGlobalQueue(socketId);
  }

  clients.delete(socketId);
}

module.exports = onDisconnect;
