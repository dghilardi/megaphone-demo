[![Megaphone](https://dghilardi.github.io/megaphone-website/brand/v1/readme.png)](https://dghilardi.github.io/megaphone-website/)

# Megaphone Examples

A chat example that delivers new messages to React clients through [Megaphone](https://github.com/dghilardi/megaphone) channels, with a Deno backend and Nginx in front.

[Integration guide](https://dghilardi.github.io/megaphone-website/docs/#integration) · [Source](https://github.com/dghilardi/megaphone-demo) · [Website](https://dghilardi.github.io/megaphone-website/)

## Usage

With Docker Compose v2 and ports 3000, 3040 and 3080 free, run from the repository root:

```sh
docker compose -f docker/docker-compose.yml up --build
```

Then try the chat:

1. Open http://localhost:3080 in two browser tabs and wait for both to show **Live**.
2. Type a message in one tab and press **Send**.
3. It appears as **You** in that tab and as **Peer** in the other.

Press Ctrl+C to stop. If a tab goes **Offline**, press **Reconnect**.

The Docker build installs the dependencies for the React app, including
[megaphone-client](https://www.npmjs.com/package/megaphone-client) 0.11.2.

Each tab gets its own read address and a public participant ID. Messages carry the public ID so other tabs never receive the sender’s read address. The demo has no login or persistent chat history.

To try the client with Deno 2.9, start the stack and run this in another terminal. It prints the next message sent from a browser tab and exits.

```sh
deno run --lock=deno/client.lock --allow-net deno/client.ts
```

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

## License

MIT. See [LICENSE](LICENSE).
