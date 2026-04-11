'use strict';

const { Redis } = require('iovalkey');

const host = process.env.VALKEY_HOST || '127.0.0.1';
const port = parseInt(process.env.VALKEY_PORT || '6379', 10);

const valkey = new Redis({ host, port, lazyConnect: true });

valkey.on('error', (err) => {
  console.error('[Valkey] connection error:', err);
});

valkey.on('connect', () => {
  console.log(`[Valkey] connected to ${host}:${port}`);
});

module.exports = valkey;
