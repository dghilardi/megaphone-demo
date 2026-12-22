#! /usr/bin/env -S deno run --allow-net

import { MegaphonePoller } from "npm:megaphone-client@0.11.2";
import { firstValueFrom } from "npm:rxjs@7.8.1";

// Use the same Nginx endpoint as the React app.
const base = new URL(Deno.args[0] ?? "http://127.0.0.1:3080").origin;
const poller = new MegaphonePoller(base, 100);
const stream = await poller.newUnboundedStream<{ message: string }>(async () => {
    const response = await fetch(`${base}/room/test`, { method: "POST" });
    if (!response.ok) throw new Error(`Could not join chat: HTTP ${response.status}`);
    const { channelUuid } = await response.json();

    return {
        channelAddress: { consumer: channelUuid, producer: "" },
        streamIds: ["new-message"],
    };
});

console.log("Joined #test. Waiting for the next message…");
const chunk = await firstValueFrom(stream);
console.log(chunk.body.message);
