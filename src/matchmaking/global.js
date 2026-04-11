'use strict';

/**
 * Global matchmaking queue (no location constraint).
 *
 * Key schema:
 *   global:queue  →  List of socket IDs waiting for any peer
 */

const valkey = require('../valkey');

const QUEUE_KEY = 'global:queue';

/**
 * Try to match a socket with any other waiting user.
 * Returns the matched socket ID, or null if no one else is waiting.
 *
 * @param {string} socketId
 * @returns {Promise<string|null>}
 */
async function findGlobalMatch(socketId) {
  const peerId = await valkey.lpop(QUEUE_KEY);
  if (peerId && peerId !== socketId) {
    return peerId;
  }

  // If we popped our own ID push it back before enqueuing ourselves properly
  if (peerId === socketId) {
    await valkey.lpush(QUEUE_KEY, peerId);
  }

  // Enqueue ourselves
  await valkey.rpush(QUEUE_KEY, socketId);
  return null;
}

/**
 * Remove a socket from the global queue (e.g. on disconnect or match).
 *
 * @param {string} socketId
 */
async function removeFromGlobalQueue(socketId) {
  await valkey.lrem(QUEUE_KEY, 0, socketId);
}

module.exports = { findGlobalMatch, removeFromGlobalQueue };
