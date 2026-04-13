'use strict';

const { findProximityMatch } = require('../matchmaking/proximity');
const { findGlobalMatch } = require('../matchmaking/global');
const { recordJoin, recordWaiting, recordMatch } = require('../analytics');

/**
 * Handle a new WebSocket connection.
 *
 * Expected initial message payload (JSON):
 * {
 *   type: "join",
 *   mode: "proximity" | "global",
 *   lat?: number,   // required when mode === "proximity"
 *   lon?: number    // required when mode === "proximity"
 * }
 *
 * The `clients` map is a Map<socketId, { ws, partnerId, lat, lon, mode }>
 * maintained by server.js.
 *
 * @param {string} socketId
 * @param {object} data   – parsed JSON from the client
 * @param {Map}    clients
 */
async function onJoin(socketId, data, clients) {
  const client = clients.get(socketId);
  if (!client) return;

  const mode = data.mode === 'proximity' ? 'proximity' : 'global';
  client.mode = mode;

  let peerId = null;

  if (mode === 'proximity') {
    const lat = parseFloat(data.lat);
    const lon = parseFloat(data.lon);

    if (!isFinite(lat) || !isFinite(lon)) {
      client.ws.send(JSON.stringify({ type: 'error', message: 'Invalid coordinates for proximity mode.' }));
      return;
    }

    client.lat = lat;
    client.lon = lon;
  }

  client.queueJoinedAt = Date.now();
  recordJoin(socketId, mode);

  if (mode === 'proximity') {
    peerId = await findProximityMatch(socketId, client.lat, client.lon);
  } else {
    peerId = await findGlobalMatch(socketId);
  }

  if (peerId) {
    let peer = clients.get(peerId);
    if (!peer) {
      // Peer disconnected while queued – try again as global fallback
      peerId = await findGlobalMatch(socketId);
      peer = peerId ? clients.get(peerId) : null;
    }

    if (!peerId || !peer) {
      client.ws.send(JSON.stringify({ type: 'waiting' }));
      recordWaiting(socketId, mode);
      return;
    }

    // Link the two clients
    client.partnerId = peerId;
    peer.partnerId = socketId;

    const matchedAt = Date.now();
    const clientWait = client.queueJoinedAt ? matchedAt - client.queueJoinedAt : undefined;
    const peerWait = peer.queueJoinedAt ? matchedAt - peer.queueJoinedAt : undefined;

    client.lastMatchedAt = matchedAt;
    peer.lastMatchedAt = matchedAt;

    recordMatch(socketId, peerId, mode, clientWait);
    recordMatch(peerId, socketId, peer.mode || mode, peerWait);

    const matchPayload = JSON.stringify({ type: 'matched' });
    client.ws.send(matchPayload);
    peer.ws.send(matchPayload);
  } else {
    client.ws.send(JSON.stringify({ type: 'waiting' }));
    recordWaiting(socketId, mode);
  }
}

module.exports = onJoin;
