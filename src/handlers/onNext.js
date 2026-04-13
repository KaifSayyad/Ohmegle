'use strict';

const { findProximityMatch, removeFromProximityQueue } = require('../matchmaking/proximity');
const { findGlobalMatch, removeFromGlobalQueue } = require('../matchmaking/global');

/**
 * Re-queue a client to find the next partner based on their current mode.
 *
 * @param {string} socketId
 * @param {Map}    clients
 */
async function requeueForNext(socketId, clients) {
  const client = clients.get(socketId);
  if (!client || !client.mode) return;

  // Remove from any existing queue before re-queueing
  if (client.mode === 'proximity' && client.lat != null && client.lon != null) {
    await removeFromProximityQueue(socketId, client.lat, client.lon);
  } else {
    await removeFromGlobalQueue(socketId);
  }

  // Re-enter the matching pool
  let peerId = null;

  if (client.mode === 'proximity' && client.lat != null && client.lon != null) {
    peerId = await findProximityMatch(socketId, client.lat, client.lon);
  } else {
    peerId = await findGlobalMatch(socketId);
  }

  if (peerId) {
    const peer = clients.get(peerId);
    if (!peer) {
      client.ws.send(JSON.stringify({ type: 'waiting' }));
      return;
    }

    client.partnerId = peerId;
    peer.partnerId = socketId;

    const matchPayload = JSON.stringify({ type: 'matched' });
    client.ws.send(matchPayload);
    peer.ws.send(matchPayload);
  } else {
    client.ws.send(JSON.stringify({ type: 'waiting' }));
  }
}

/**
 * Handle a "next" request – disconnect the current partner and look for a new one.
 *
 * Expected payload (JSON):
 * { type: "next" }
 *
 * @param {string} socketId
 * @param {Map}    clients
 */
async function onNext(socketId, clients) {
  const client = clients.get(socketId);
  if (!client) return;

  // Notify and unlink current partner
  if (client.partnerId) {
    const partner = clients.get(client.partnerId);
    if (partner) {
      partner.partnerId = null;
      partner.ws.send(JSON.stringify({ type: 'partner_disconnected' }));
    }
    client.partnerId = null;
  }

  await requeueForNext(socketId, clients);
}

module.exports = onNext;
module.exports.requeueForNext = requeueForNext;
