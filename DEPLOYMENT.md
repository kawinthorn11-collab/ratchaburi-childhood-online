# Share the V3 game on Render (free compute)

Use one Docker **Free Web Service** for the game page and Rust multiplayer server. No tunnel, static-site split, disk, database, or paid resource is required. This repository is deployment-ready configuration, not a live deployment.

1. Once the release branch is available in your Git provider, sign in to Render and choose **New → Blueprint**. Connect the repository and select the `v3-living-ratchaburi` branch with root-level `render.yaml`.
2. Before applying, verify that the preview shows exactly one Docker web service on the **Free** compute plan. Keep Render's default `PORT` (10000); the app listens on all interfaces and serves `docs/` from the container.
3. Use the resulting `https://<service>.onrender.com/` URL for both players. It serves multiplayer on `wss://<service>.onrender.com/ws` automatically. No `?ws=` or custom WebSocket URL is needed. On a reused browser with an old custom URL, clear that override or open a fresh private window.
4. Gameplay can be deployed without providing an AI credential. If enabling an external AI provider, use only the service's **Environment** page to configure server-side `NPC_AI_API_KEY` (secret), `NPC_AI_BASE_URL` (a public HTTPS OpenAI-compatible base ending in `/v1`), and, where needed, `NPC_AI_MODEL` (`nvidia/nvidia/nemotron-3.5-lightning-30b-a3b`). No cloud provider endpoint is configured by default; leave the AI variables unset to use the local scripted dialogue fallback. Do not commit credentials, pass it as a build argument, paste it into browser settings, or configure a localhost/LAN router URL for the cloud container. AI-provider requests may have separate costs; leave the key unset for the free-only path.

## Smoke test

```sh
# Local, when Docker is available:
docker build -t ratchaburi-childhood-online .
docker run --rm -p 127.0.0.1:8080:10000 ratchaburi-childhood-online
# In another terminal, or use the Render HTTPS origin after deploy:
origin=http://127.0.0.1:8080
curl -fSs --max-time 90 "$origin/health" # {"status":"ok","online":0} before clients join
curl -fSs --max-time 90 "$origin/" -o /dev/null
```

Open the same origin in two separate browser profiles/windows, join under distinct names, and move each avatar. Each player should see the other move. Confirm `/health` reports at least two online while both are connected. In a browser Network panel, the `/ws` connection should show HTTP 101 (and use WSS over HTTPS). On a reconnect or cold start, reload after the service is awake.

Render's Free tier can spin down after 15 minutes without inbound traffic, takes about a minute to wake, and has an ephemeral filesystem. Deployments and restarts disconnect clients and reset in-memory sessions. This is a shareable hobby/demo host, not an always-on or persistent world.

Official references: [Blueprint YAML](https://render.com/docs/blueprint-spec), [Free instances](https://render.com/docs/free), [HTTP health checks](https://render.com/docs/health-checks), [WebSockets](https://render.com/docs/websocket), [environment variables](https://render.com/docs/configure-environment-variables).
