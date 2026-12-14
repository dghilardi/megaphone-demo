# Megaphone demo

Demo chat project using megaphone channels to subscribe for new messages.

## Usage

Just build and start containers from dockek compose:

```sh
cd docker
docker-compose build
docker-compose up
```

The frontend is exposed at port 3080, so just go to http://localhost:3080 and have fun :)
## Streaming smoke test

With Node.js 24 and Docker Compose 2.24.4 or newer, run from the repository root:

```sh
npm ci --prefix react-vite-demo
./scripts/smoke.sh
```

The test starts an isolated Compose project, opens a chat stream through Nginx and
checks that the JS client receives the message during its first poll. The script
removes its containers and network when it ends. To test a local SDK build, set
`MEGAPHONE_DEMO_SDK` to the absolute path of its built ESM entry point.
