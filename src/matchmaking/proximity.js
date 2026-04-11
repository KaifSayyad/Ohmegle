'use strict';

/**
 * Proximity-based matchmaking queue.
 *
 * Users are bucketed by rounded latitude/longitude so that nearby users are
 * matched first.  The bucket key is built from coordinates rounded to the
 * nearest integer degree (~111 km grid).
 *
 * Data is stored in Valkey so it survives server restarts and works across
 * multiple app instances.
 *
 * Key schema:
 *   proximity:queue:<lat>:<lon>  →  List of socket IDs waiting in that cell
 */

const valkey = require('../valkey');

const QUEUE_PREFIX = 'proximity:queue';
const QUEUE_TTL_SECONDS = 60; // expire stale queues

/**
 * Build a Valkey key for a geographic bucket.
 * @param {number} lat
 * @param {number} lon
 */
function bucketKey(lat, lon) {
  const roundedLat = Math.round(lat);
  const roundedLon = Math.round(lon);
  return `${QUEUE_PREFIX}:${roundedLat}:${roundedLon}`;
}

/**
 * Try to match a new user with someone already waiting nearby.
 * Returns the matched socket ID, or null if no match was found.
 *
 * @param {string} socketId
 * @param {number} lat
 * @param {number} lon
 * @returns {Promise<string|null>}
 */
async function findProximityMatch(socketId, lat, lon) {
  const key = bucketKey(lat, lon);

  // Attempt to pop a waiting peer from the same geographic bucket
  const peerId = await valkey.lpop(key);
  if (peerId && peerId !== socketId) {
    return peerId;
  }

  // If we popped our own ID (shouldn't normally happen), push it back and
  // fall through to enqueue ourselves below.
  if (peerId === socketId) {
    await valkey.lpush(key, peerId);
  }

  // No match found – add ourselves to the queue
  await valkey.rpush(key, socketId);
  await valkey.expire(key, QUEUE_TTL_SECONDS);
  return null;
}

/**
 * Remove a socket ID from any proximity queue it may be waiting in.
 *
 * @param {string} socketId
 * @param {number} lat
 * @param {number} lon
 */
async function removeFromProximityQueue(socketId, lat, lon) {
  const key = bucketKey(lat, lon);
  await valkey.lrem(key, 0, socketId);
}

module.exports = { findProximityMatch, removeFromProximityQueue };
