'use strict';

const { findProximityMatch } = require('../matchmaking/proximity');
const { findGlobalMatch } = require('../matchmaking/global');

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

    peerId = await findProximityMatch(socketId, lat, lon);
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
      return;
    }

    // Link the two clients
    client.partnerId = peerId;
    peer.partnerId = socketId;

    const matchPayload = JSON.stringify({ type: 'matched' });
    client.ws.send(matchPayload);
    peer.ws.send(matchPayload);
  } else {
    client.ws.send(JSON.stringify({ type: 'waiting' }));
  }
}

module.exports = onJoin;
