# Proxy

A small shared-agency experiment. Two people share a conversation, each with an optional AI Proxy. A private draft gives its owner time to steer or cancel before it sends. Direct replies supersede pending drafts.

## Run locally

Requires Node.js 24 and npm.

```sh
npm install
cp .env.example .env
npm run dev
```

Open http://localhost:3000. The server prints separate access codes for Alex and Blair. Enter a code to join. Use Settings → Switch participant to switch locally, or open another browser profile or device with the other code. Keep codes private. For a trusted LAN, set `HOST=0.0.0.0` in .env and use the host's LAN address. The default listens only on loopback. Use HTTPS and appropriate deployment authentication before exposing this prototype publicly.

The default provider is a free deterministic mock. For a real OpenAI-compatible API, set `PROVIDER=openai`, `OPENAI_API_KEY`, `OPENAI_BASE_URL` (including /v1 if required), and `OPENAI_MODEL` in .env. Keys remain on the server. API calls may incur costs. Enable each Proxy independently in Settings.

```sh
npm test
npm run build
npm start
```

## Behavior and storage

The server checks scheduled responses every 200 ms. Send now releases an available draft immediately. Steering invalidates the original draft and sends the revision as soon as generation finishes. Typing alone leaves the timer running. Disabling a Proxy, cancelling, sending directly, or receiving a newer message invalidates outstanding work. A direct message resets the automatic exchange limit of six Proxy replies. The server continues scheduling while browsers are disconnected.

SQLite in `proxy-data/proxy.sqlite` stores the conversation, private settings, access codes, pending work, draft revisions, steering, feedback and review positions. Feedback records include the original message and preceding context. Feedback is included in subsequent real-provider prompts. Editable learned preferences can be maintained in Settings. Catch-up excludes the owner’s direct messages and flags possible Proxy commitments for review. The database is the single source of truth. Back it up securely and run only one server process per data directory. Set `DATA_DIR` to change the location.

`core.ts` owns persistence, generation and execution. `server.ts` exposes the authenticated conversation API and serves the UI. The client receives change notifications through authenticated server-sent events and refreshes its private view. Countdown display uses a server clock offset. Pending responses and settings are returned only to their owner. Access codes are bearer credentials, suitable for a small trusted experiment.

## Future directions

Possible experiments include conversation-, participant-, topic- and action-specific delays, explicit approval for certain actions, external messaging APIs, richer human–Proxy synchronization, structured behavioral memory, persistent psychological profiles, Psych Map integration, hypothesis exploration, personalized ML models, learned timing, intervention prediction, LoRA adapters, distillation and quantization, locally executable personalized models, arbitrary agent actions, clinician-supervised therapeutic agents, and InfRing integration. These are outside V0.

## Production browser deployment

With Docker installed, run `docker compose up --build -d` and open http://localhost:3000. Retrieve participant codes with `docker compose logs proxy`. The named volume preserves data across restarts. Use `docker compose down` to stop without deleting data.

For a hosted deployment, build the Docker image and run one instance on a container host with a persistent volume mounted at `/data`. Configure the provider environment variables on the host and terminate HTTPS at its reverse proxy. The container listens on port 3000. Keep the service and logs restricted to participants. The Compose port binds to localhost by default. Serverless functions and ephemeral filesystems cannot run the persistent scheduler reliably.

Without Docker, use `npm run build && npm start` for production locally. Set `HOST=0.0.0.0` only when network access is intended.
