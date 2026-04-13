'use strict';

const { recordMessage } = require('../analytics');

/**
 * Relay a chat message from one user to their matched partner.
 *
 * Expected payload (JSON):
 * {
 *   type: "message",
 *   text: string
 * }
 *
 * @param {string} socketId
 * @param {object} data
 * @param {Map}    clients
 */
function onMessage(socketId, data, clients) {
  const client = clients.get(socketId);
  if (!client || !client.partnerId) return;

  const partner = clients.get(client.partnerId);
  if (!partner) return;

  const text = typeof data.text === 'string' ? data.text.trim() : '';
  if (!text) return;

  recordMessage(socketId, client.partnerId, client.mode);
  partner.ws.send(JSON.stringify({ type: 'message', text }));
}

module.exports = onMessage;
