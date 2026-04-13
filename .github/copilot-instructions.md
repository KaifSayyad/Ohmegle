# Ohmegle Project Knowledge File

## Overview

Ohmegle is a modern, containerized chat application inspired by Omegle, featuring geo-proximity-based matchmaking. It uses a Node.js WebSocket backend, an Angular single-page frontend, and Valkey (Redis-compatible) for matchmaking queues. The system is production-ready, with Docker Compose orchestration, Nginx as a reverse proxy (serving both frontend and WebSocket backend), SSL via Let's Encrypt, and automated CI/CD with GitHub Actions.

---


## Architecture
- **Nginx**: Handles HTTP/HTTPS, SSL termination, serves Angular frontend from `/`, and proxies `/ws` to backend. Only Nginx is exposed to the internet.
- **Frontend (Angular)**: Single-page app (SPA) in `frontend/`, built to `dist/` and served by Nginx.
- **App (Node.js)**: WebSocket server (port 3000, `/ws` route only) for chat and matchmaking logic.
- **Valkey**: Redis-compatible in-memory store for matchmaking queues (proximity and global).
- **Certbot**: For SSL certificate management (Let's Encrypt).
- All services run in a private Docker network (`ohmegle-net`).

---


## Key Files & Directories
- `frontend/`: Angular SPA source code.
- `frontend/Dockerfile`: Builds and serves Angular app with Nginx.
- `src/server.js`: Main Node.js WebSocket server (handles `/ws` route only).
- `src/handlers/`: Event handlers for join, message, next, and disconnect.
- `src/matchmaking/`: Implements proximity and global matchmaking using Valkey.
- `src/valkey.js`: Valkey (Redis) client setup.
- `nginx/nginx.conf`: Nginx config for HTTP/HTTPS, static frontend, and `/ws` WebSocket proxy.
- `docker-compose.yml`: Multi-service orchestration (frontend/nginx, app, valkey, certbot).
- `Dockerfile`: Node.js app containerization.
- `pm2.config.js`: PM2 config for running app outside Docker (optional).

---


## Setup & Development
### Prerequisites
- Docker Desktop (with Compose)
- Node.js 20+ (only if running outside Docker)
- DockerHub account (for CI/CD)

### Local Development
- Copy `dev.env` to `.env` and set `DOCKERHUB_USERNAME`.
- Run `docker compose build && docker compose up` to start all services (frontend, backend, valkey, nginx).
- For direct Node.js dev, run Valkey via Docker and app with `node src/server.js` or `npx pm2 start pm2.config.js`.
- For Angular frontend dev, run `npm install && npm start` in `frontend/` (hot reload on port 4200). Point the WebSocket URL at `ws://localhost:3000/ws`.
- WebSocket server: `ws://localhost:3000/ws` (no SSL in dev).

### Environment Variables
- `PORT`, `VALKEY_HOST`, `VALKEY_PORT`, `VALKEY_VERSION`, `DOCKERHUB_USERNAME`, `HTTP_PORT`, `HTTPS_PORT`.
- `.env` file is used by Docker Compose.

---


## Deployment & CI/CD
- **EC2 Bootstrap**: Install Docker, Docker Compose, open ports 80/443, set up directory structure.
- **SSL**: Use Certbot for initial certificate, then auto-renew via cron.
- **GitHub Actions**: On push to `main`, builds and pushes backend and frontend Docker images, deploys to EC2 with zero-downtime (all services).
- **Secrets**: Managed via GitHub repository secrets (never committed).

---


## WebSocket API
- **Client → Server**:
  - `join` (mode: `global` or `proximity`, with lat/lon for proximity)
  - `message` (text)
  - `next` (skip partner)
- **Server → Client**:
  - `waiting`, `matched`, `message`, `partner_disconnected`, `error`

---


## Project Conventions & Tips
- All async queue operations use Valkey (see `src/matchmaking/`).
- Proximity buckets are 1-degree lat/lon (approx. 111km grid).
- Only Nginx is exposed; app and Valkey are internal.
- For production, always use HTTPS via Nginx.
- For local dev, connect directly to backend (`ws://localhost:3000/ws`).
- Use Angular SPA for main UI; legacy `index.html` is for quick WebSocket testing only.
- All environment variables are documented in README and `.env`.
- Use PM2 only if running outside Docker.

---


## Potential Pitfalls
- Ensure Valkey is running and accessible to the app.
- For proximity mode, invalid/missing lat/lon will cause errors.
- SSL setup requires DNS A record to point to EC2 before running Certbot.
- All secrets must be set in GitHub for CI/CD to work.
- Docker Compose must be run from the project root.
- Nginx must proxy `/ws` to backend for WebSocket connections (see `nginx.conf`).

---


## Useful Commands
- `docker compose build && docker compose up` – Start all services
- `node src/server.js` – Run app directly (needs Valkey running)
- `npx pm2 start pm2.config.js` – Run with PM2
- `docker compose up -d nginx` – Start only Nginx (for Certbot)
- `docker compose run --rm certbot certonly ...` – Manual SSL
- `cd frontend && npm install && npm start` – Angular frontend dev server

---


## See Also
- [README.md](../README.md) – Full setup, deployment, and API docs
- [nginx/nginx.conf](../nginx/nginx.conf) – Nginx/SSL/WebSocket config
- [src/server.js](../src/server.js) – Main server logic
- [src/matchmaking/proximity.js](../src/matchmaking/proximity.js) – Proximity queue logic
- [src/matchmaking/global.js](../src/matchmaking/global.js) – Global queue logic

---


## Example Prompts for AI Agents
- "How do I run the app locally with Docker Compose?"
- "How do I run the Angular frontend locally?"
- "How do I configure Nginx to serve the frontend and proxy /ws?"
- "What environment variables are required for deployment?"
- "How does proximity matchmaking work in this project?"
- "How do I add a new message type to the WebSocket API?"
- "How do I set up SSL for production?"

---


## Next Steps: Agent Customizations
- **Instruction**: Add applyTo-based instructions for frontend (frontend/) vs backend (src/).
- **Skill**: Create a skill for Valkey-based queue management.
- **Prompt**: Example prompt for debugging WebSocket connections.
- **Agent**: Specialized agent for CI/CD troubleshooting (GitHub Actions, Docker, EC2).

See `README.md` for more details and update this file as the project evolves.
