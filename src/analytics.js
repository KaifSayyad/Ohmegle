'use strict';

const { randomUUID } = require('crypto');
const valkey = require('./valkey');

const gaMeasurementId = (process.env.GA_MEASUREMENT_ID || '').trim();
const gaApiSecret = (process.env.GA_API_SECRET || '').trim();
const gaEndpoint =
  gaMeasurementId && gaApiSecret
    ? `https://www.google-analytics.com/mp/collect?measurement_id=${encodeURIComponent(
        gaMeasurementId
      )}&api_secret=${encodeURIComponent(gaApiSecret)}`
    : null;
const fallbackClientId = randomUUID();

const metrics = {
  joined: 0,
  matched: 0,
  messages: 0,
  next: 0,
  disconnects: 0,
  waitSamples: 0,
  totalWaitMs: 0
};

function normalizeKey(key) {
  if (!key) return null;
  const normalized = key
    .toString()
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/[^a-z0-9_]/gi, '_')
    .replace(/^_+|_+$/g, '')
    .toLowerCase()
    .slice(0, 40);
  return normalized || null;
}

function normalizeEventName(name) {
  return normalizeKey(name) || 'event';
}

function buildGaParams(params = {}) {
  const normalized = {};
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) {
      continue;
    }
    if (typeof value === 'object') {
      continue;
    }

    const normalizedKey = normalizeKey(key);
    if (!normalizedKey) {
      continue;
    }

    normalized[normalizedKey] = value;
  }
  return normalized;
}

async function sendGaEvent(event, payload = {}) {
  if (!gaEndpoint) {
    return;
  }

  const { userId, ...rest } = payload;
  const body = {
    client_id: userId || fallbackClientId,
    user_id: userId || undefined,
    events: [
      {
        name: normalizeEventName(event),
        params: buildGaParams(rest)
      }
    ]
  };

  try {
    const res = await fetch(gaEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (!res.ok) {
      const text = await res.text().catch(() => res.statusText);
      console.error('[GA4] capture failed:', res.status, text);
    }
  } catch (err) {
    console.error('[GA4] capture error:', err);
  }
}

function safeLatencyMs(latency) {
  if (typeof latency !== 'number' || !Number.isFinite(latency)) {
    return undefined;
  }
  return latency < 0 ? 0 : Math.round(latency);
}

function logEvent(event, payload = {}) {
  const body = {
    ts: new Date().toISOString(),
    event,
    ...payload
  };
  console.log(JSON.stringify(body));
}

function captureServerEvent(event, { userId, partnerId, mode, latencyMs, properties = {} } = {}) {
  const payload = {
    userId,
    partnerId,
    mode,
    latencyMs: safeLatencyMs(latencyMs),
    ...properties
  };

  logEvent(event, payload);

  sendGaEvent(event, payload).catch((err) => {
    console.error('[GA4] capture error:', err);
  });
}

function recordJoin(userId, mode) {
  metrics.joined += 1;
  captureServerEvent('joined_queue', { userId, mode });
}

function recordWaiting(userId, mode) {
  captureServerEvent('waiting', { userId, mode });
}

function recordMatch(userId, partnerId, mode, latencyMs) {
  metrics.matched += 1;

  const wait = safeLatencyMs(latencyMs);
  if (wait !== undefined) {
    metrics.waitSamples += 1;
    metrics.totalWaitMs += wait;
  }

  captureServerEvent('matched', { userId, partnerId, mode, latencyMs: wait });
}

function recordMessage(userId, partnerId, mode) {
  metrics.messages += 1;
  captureServerEvent('message_sent', { userId, partnerId, mode });
}

function recordNext(userId, partnerId, mode, properties = {}) {
  metrics.next += 1;
  captureServerEvent('next', { userId, partnerId, mode, ...properties });
}

function recordDisconnect(userId, partnerId, mode, properties = {}) {
  metrics.disconnects += 1;
  captureServerEvent('disconnect', { userId, partnerId, mode, ...properties });
}

async function scanKeys(pattern) {
  let cursor = '0';
  const keys = [];

  do {
    const [nextCursor, batch] = await valkey.scan(cursor, 'MATCH', pattern, 'COUNT', 50);
    if (Array.isArray(batch) && batch.length) {
      keys.push(...batch);
    }
    cursor = nextCursor;
  } while (cursor !== '0');

  return keys;
}


async function getQueueLengths() {
  const globalQueue = await valkey.llen('global:queue');

  const proximityKeys = await scanKeys('proximity:queue:*');
  let proximityQueue = 0;
  for (const key of proximityKeys) {
    const len = await valkey.llen(key);
    proximityQueue += len;
  }

  return { globalQueue, proximityQueue };
}

function getMetricSnapshot() {
  const averageWaitMs = metrics.waitSamples ? metrics.totalWaitMs / metrics.waitSamples : 0;
  const matchRate = metrics.joined ? metrics.matched / metrics.joined : 0;

  return {
    ...metrics,
    averageWaitMs,
    matchRate
  };
}

async function buildMetricsPayload() {
  const [queues, counters] = await Promise.all([getQueueLengths(), Promise.resolve(getMetricSnapshot())]);

  const lines = [
    '# HELP ohmegle_queue_length Number of users waiting in each queue',
    '# TYPE ohmegle_queue_length gauge',
    `ohmegle_queue_length{type="global"} ${queues.globalQueue}`,
    `ohmegle_queue_length{type="proximity"} ${queues.proximityQueue}`,
    '# HELP ohmegle_events_total Count of key chat lifecycle events',
    '# TYPE ohmegle_events_total counter',
    `ohmegle_events_total{event="joined_queue"} ${metrics.joined}`,
    `ohmegle_events_total{event="matched"} ${metrics.matched}`,
    `ohmegle_events_total{event="message"} ${metrics.messages}`,
    `ohmegle_events_total{event="next"} ${metrics.next}`,
    `ohmegle_events_total{event="disconnect"} ${metrics.disconnects}`,
    '# HELP ohmegle_match_rate Ratio of matches to joins in this process',
    '# TYPE ohmegle_match_rate gauge',
    `ohmegle_match_rate ${counters.matchRate}`,
    '# HELP ohmegle_average_wait_ms Average wait time between join and match',
    '# TYPE ohmegle_average_wait_ms gauge',
    `ohmegle_average_wait_ms ${counters.averageWaitMs}`
  ];

  return lines.join('\n') + '\n';
}

module.exports = {
  recordJoin,
  recordWaiting,
  recordMatch,
  recordMessage,
  recordNext,
  recordDisconnect,
  buildMetricsPayload
};
