module.exports = {
  apps: [
    {
      name: 'ohmegle-backend',
      script: 'src/server.js',
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: '512M',
      env: {
        NODE_ENV: 'production',
        PORT: 3000,
        VALKEY_HOST: '127.0.0.1',
        VALKEY_PORT: 6379,
      },
    },
  ],
};
