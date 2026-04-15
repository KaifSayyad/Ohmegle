
# Ohmegle

[ohmegle.in](https://ohmegle.in) — Live Demo

Ohmegle is a modern, containerized chat app inspired by Omegle, featuring **geo-proximity based matchmaking**. Users are matched with nearby strangers first; if no nearby match exists, they fall back to a global queue. The project includes a Node.js WebSocket backend, an Angular SPA frontend, Valkey (Redis-compatible) for matchmaking queues, and a production-ready Docker/Nginx/SSL/CI-CD setup.

---

## Table of Contents

1. [Architecture Overview](#architecture-overview)
2. [Environment Variables](#environment-variables)
3. [Local Development Setup](#local-development-setup)
4. [GitHub Repository Setup](#github-repository-setup)
5. [EC2 Instance Bootstrap](#ec2-instance-bootstrap)
6. [First-Time SSL Certificate](#first-time-ssl-certificate)
7. [CI/CD Pipeline (GitHub Actions)](#cicd-pipeline-github-actions)
8. [Day-to-Day Workflow](#day-to-day-workflow)
9. [WebSocket API Reference](#websocket-api-reference)
10. [Certificate Auto-Renewal](#certificate-auto-renewal)

---

## Architecture Overview

```
Internet
   │
   ▼
Nginx (:80/:443)  ──── Certbot (Let's Encrypt)
   │
   ▼  (proxy_pass, WebSocket upgrade)
App (Node.js :3000)
   │
   ▼
Valkey (Redis-compatible, :6379, internal only)
```

All four services run in an isolated Docker network (`ohmegle-net`).  
**Only Nginx is exposed to the internet.** The app and Valkey are unreachable from outside.

The Node backend emits JSONL logs for chat lifecycle events (joined, waiting, matched, message, next, disconnect), can optionally ship them to Google Analytics 4 via the Measurement Protocol when `GA_MEASUREMENT_ID` and `GA_API_SECRET` are set, and exposes a Prometheus-friendly `/metrics` endpoint with queue depths, match rate, and average wait time.

---

## Environment Variables

| Variable            | Default         | Description                                      |
|---------------------|-----------------|--------------------------------------------------|
| `PORT`              | `3000`          | Port the Node.js WebSocket server listens on     |
| `VALKEY_HOST`       | `valkey`        | Valkey hostname (service name inside Docker)     |
| `VALKEY_PORT`       | `6379`          | Valkey port                                      |
| `VALKEY_VERSION`    | `7-alpine`      | Valkey Docker image tag                          |
| `DOCKERHUB_USERNAME`| —               | Your DockerHub username (used in image tag)      |
| `HTTP_PORT`         | `80`            | Host-side HTTP port binding for Nginx            |
| `HTTPS_PORT`        | `443`           | Host-side HTTPS port binding for Nginx           |
| `IMAGE_TAG`         | `latest`        | Docker tag for backend/frontend images (used during deploy) |
| `GA_MEASUREMENT_ID` | —               | Optional: GA4 measurement ID (G-XXXX) used by frontend gtag and backend Measurement Protocol calls |
| `GA_API_SECRET`     | —               | Optional: GA4 Measurement Protocol API secret (create under your GA4 data stream)                |
| `NG_APP_POSTHOG_PROJECT_TOKEN` | — | Optional: PostHog project API token used by the frontend |
| `NG_APP_POSTHOG_HOST` | `https://app.posthog.com` | Optional: PostHog ingestion host (set to your self-hosted PostHog domain if not using cloud) |
| `GOOGLE_ADSENSE_CLIENT_ID` | `ca-pub-7967152118784440` | Google AdSense publisher client ID used by the frontend loader and meta tag |

`docker compose` automatically reads variables from a file named `.env` in the same directory as `docker-compose.yml`.

---

## Local Development Setup

### Prerequisites

- [Docker Desktop](https://docs.docker.com/get-docker/) (includes Docker Compose)
- [Node.js 20+](https://nodejs.org/) (only needed if running without Docker)
- A DockerHub account

### Steps

```bash
# 1. Clone the repository
git clone https://github.com/KaifSayyad/Ohmegle.git
cd Ohmegle

# 2. Install Node dependencies (optional – only for running outside Docker)
npm install

# 3. Create your local environment file
#    dev.env is ignored by git; .env is what docker compose reads by default.
cp dev.env .env
# Open .env and set DOCKERHUB_USERNAME to your actual DockerHub username.
```

#### Option A – Run with Docker Compose (recommended)

```bash
# Build the image locally and start all services
docker compose build
docker compose up
```

The WebSocket server is now accessible at `ws://localhost:3000` (directly, bypassing Nginx locally).

> **Note:** SSL/HTTPS is a production-only concern. For local dev, connect directly to port 3000.

#### Option B – Run Node directly (no Docker)

You need a local Valkey or Redis instance running on `127.0.0.1:6379`.

```bash
# Start Valkey only via Docker
docker compose up -d valkey

# Run the app
node src/server.js
# or with PM2:
npx pm2 start pm2.config.js
```


#### Angular frontend

- The Angular single-page client lives in `frontend/`. Run `npm install` and `npm start` inside that folder for a hot-reload dev server (defaults to port 4200). Point the WebSocket URL at `ws://localhost:3000/ws` while developing locally.
- The production Nginx image (built from `frontend/Dockerfile`) bakes the compiled Angular `dist` into `/usr/share/nginx/html`. Hitting `http://localhost` (or your domain) serves the Angular app from `/`, while `/ws` is proxied to the Node backend for WebSocket upgrades.
- Client-side analytics: the frontend loads Google Analytics 4 when `window.GA_MEASUREMENT_ID` or `<meta name="ga-measurement-id" ...>` contains a measurement ID (format `G-XXXX`). Page views, connect attempts, match state changes, and match durations are captured when GA is available.
- Frontend runtime env: the Nginx container renders `/usr/share/nginx/html/env.js` on startup from `GA_MEASUREMENT_ID`, `NG_APP_POSTHOG_PROJECT_TOKEN`, `NG_APP_POSTHOG_HOST`, and `GOOGLE_ADSENSE_CLIENT_ID`. Set these on the `nginx` service (e.g., via `.env` + `docker compose`) so the SPA can read them at runtime.

---

## GitHub Repository Setup

### 1. Fork / push the repository

Push to a repository you own on GitHub. The CI/CD pipeline triggers on every push to `main`.

### 2. Add GitHub Secrets

Go to **Settings → Secrets and variables → Actions → New repository secret** and add:

| Secret Name          | Value                                                                    |
|----------------------|--------------------------------------------------------------------------|
| `DOCKERHUB_USERNAME` | Your DockerHub username                                                  |
| `DOCKERHUB_TOKEN`    | DockerHub access token – generate at hub.docker.com → Account Settings → Security |
| `EC2_HOST`           | EC2 public IP address or domain name                                     |
| `EC2_SSH_KEY`        | Full contents of the `.pem` private key file used to SSH into EC2        |
| `APP_PORT`           | `3000` (or your custom port)                                             |
| `VALKEY_PORT`        | `6379` (or your custom port)                                             |
| `AWS_ACCESS_KEY_ID`  | AWS access key with permissions to start/stop/describe the EC2 instance  |
| `AWS_SECRET_ACCESS_KEY` | AWS secret key that matches the access key                            |
| `AWS_SESSION_TOKEN`  | (Optional) Session token if you use temporary AWS credentials            |
| `AWS_REGION`         | AWS region where the EC2 instance runs (e.g., `us-east-1`)               |
| `EC2_INSTANCE_ID`    | Default EC2 instance ID for start/stop/status workflows                  |

> The deploy workflow writes these secrets into a `.env` file on the EC2 server before starting Docker Compose, so **no secrets are baked into images or committed to the repository**.

### EC2 power workflows

The repository includes three manual GitHub Actions under **Actions** → **Start EC2 Instance**, **Stop EC2 Instance**, and **EC2 Instance Status**. They use the AWS credentials above and default to the `EC2_INSTANCE_ID` secret. You can override the instance ID at dispatch time. The start/stop jobs wait for the requested state when the `wait` input is left enabled. None of these workflows terminate or delete the instance.

---

## EC2 Instance Bootstrap

Run these commands **once** on a fresh Ubuntu EC2 instance.

### 1. Connect to the instance

```bash
ssh -i your-key.pem ubuntu@<EC2_PUBLIC_IP>
```

### 2. Install Docker

```bash
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker ubuntu
newgrp docker
```

### 3. Install Docker Compose plugin

```bash
sudo apt update && sudo apt install -y docker-compose-plugin
```

### 4. Create the directory structure

```bash
mkdir -p ~/ohmegle-backend/nginx
mkdir -p ~/ohmegle-backend/certbot/conf
mkdir -p ~/ohmegle-backend/certbot/www
```

### 5. Open firewall ports

In the AWS Console → EC2 → Security Groups, ensure the instance's security group allows:

| Port | Protocol | Source    |
|------|----------|-----------|
| 22   | TCP      | Your IP   |
| 80   | TCP      | 0.0.0.0/0 |
| 443  | TCP      | 0.0.0.0/0 |

---

## First-Time SSL Certificate

These steps run **once** on the EC2 instance, before the full stack is started.

> Make sure your domain's DNS A record points to the EC2 public IP before running certbot.

```bash
cd ~/ohmegle-backend

# Start Nginx (HTTP only) so Certbot can complete the ACME challenge
docker-compose up -d nginx

# Request the certificate
docker-compose run --rm certbot certonly \
  --webroot \
  --webroot-path=/var/www/certbot \
  -d ohmegle.in \
  -d www.ohmegle.in \
  --email rottennick25@gmail.com \
  --agree-tos \
  --no-eff-email

docker compose run --rm certbot certonly \
 --manual \
 --preferred-challenges=dns \
 -d ohmegle.com \
 -d www.ohmegle.com \
 --email rottennick25@gmail.com \
 --agree-tos

 
# Bring the full stack up
docker compose up -d
```

> Nginx now redirects HTTP to HTTPS and terminates TLS on port 443 using the certificates mounted at `/etc/letsencrypt/live/ohmegle.in/` (from `certbot/conf`). If you issued a certificate for a different domain, update `server_name` and the certificate paths in `nginx/nginx.conf` accordingly.

---

## CI/CD Pipeline (GitHub Actions)

The workflow at `.github/workflows/deploy.yml` runs automatically on every push to `main`.

### What it does

```
Push to main
    │
    ▼
[build-and-push job]
    ├── Checkout code
    ├── Log in to DockerHub
    ├── Build & push backend → DockerHub (DOCKERHUB_USERNAME/ohmegle-backend:latest)
    └── Build & push frontend → DockerHub (DOCKERHUB_USERNAME/ohmegle-frontend:latest)
    │
    ▼  (needs: build-and-push)
[deploy job]
    ├── Checkout code
    ├── SCP docker-compose.yml + nginx/nginx.conf → EC2
    ├── SSH into EC2
    │     ├── Write .env from GitHub Secrets
    │     ├── docker compose pull app nginx valkey
    │     ├── docker compose up -d --remove-orphans
    │     └── docker image prune -f
```

> The frontend `dist` is baked into the Nginx image, so the deploy pulls and starts **app + Nginx + Valkey** together.

Manual branch deploys: `.github/workflows/deploy-branch.yml` provides a `workflow_dispatch` trigger with `branch` and optional `image_tag` inputs. It builds/pushes images tagged to that branch name (or the provided tag) and deploys them to the same EC2 target while honoring the configured `IMAGE_TAG`.

---

## Day-to-Day Workflow

```bash
# 1. Make code changes locally
# 2. Test locally
docker compose up --build

# 3. Commit and push
git add .
git commit -m "feat: your change"
git push origin main

# 4. GitHub Actions automatically:
#    - Builds new backend + frontend images
#    - Pushes them to DockerHub
#    - Deploys them to EC2

# Total push-to-live time: ~2-3 minutes
```

---

## WebSocket API Reference


Connect to `wss://ohmegle.in/ws` (production) or `ws://localhost:3000/ws` (local dev).

### Client → Server messages

#### `join` — Enter the matchmaking queue

```json
{ "type": "join", "mode": "global" }
```

```json
{ "type": "join", "mode": "proximity", "lat": 28.6139, "lon": 77.2090 }
```

#### `message` — Send a chat message to your partner

```json
{ "type": "message", "text": "Hello!" }
```

#### `next` — Skip current partner and find a new one

```json
{ "type": "next" }
```

### Server → Client messages

| Message                          | Description                                       |
|----------------------------------|---------------------------------------------------|
| `{ "type": "waiting" }`          | You are in the queue, waiting for a partner       |
| `{ "type": "matched" }`          | A partner has been found; chat can begin          |
| `{ "type": "message", "text" }`  | Incoming message from your partner                |
| `{ "type": "partner_disconnected" }` | Your partner left or pressed Next             |
| `{ "type": "error", "message" }` | An error occurred (invalid JSON, bad coords, …)  |

---

## Certificate Auto-Renewal

Add the following line to `crontab -e` on the EC2 instance to renew the certificate daily at 3:00 AM (certbot only renews if expiry is within 30 days):

```cron
0 3 * * * docker compose -f /home/ubuntu/ohmegle-backend/docker-compose.yml run --rm certbot renew --quiet && docker compose -f /home/ubuntu/ohmegle-backend/docker-compose.yml exec nginx nginx -s reload
```
