import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { firstValueFrom, timeout } from "rxjs";

const sdkPath = process.env.MEGAPHONE_DEMO_SDK ?? "megaphone-client";
const { MegaphonePoller } = await import(sdkPath);
const baseUrl = process.env.MEGAPHONE_DEMO_URL ?? "http://127.0.0.1:3080";
const upstreamFetch = globalThis.fetch;

async function createRoomChannel(room) {
    const url = `${baseUrl}/room/${room}`;
    let failure;
    for (let attempt = 0; attempt < 20; attempt++) {
        try {
            const response = await upstreamFetch(url, {
                method: "POST",
                signal: AbortSignal.timeout(1000),
            });
            if (response.ok) return await response.json();
            failure = new Error(`Room registration returned HTTP ${response.status}`);
            await response.body?.cancel();
        } catch (error) {
            failure = error;
        }
        await delay(250);
    }
    throw failure;
}

test("chat reuses its channel and reaches the SDK through Nginx during the first poll", { timeout: 40000 }, async t => {
    const room = "smoke";
    const channel = await createRoomChannel(room);
    assert.ok(channel.channelUuid);

    const reuse = await upstreamFetch(`${baseUrl}/room/${room}`, {
        method: "POST",
        headers: { "use-channel": channel.channelUuid },
        signal: AbortSignal.timeout(5000),
    });
    assert.equal(reuse.status, 200);
    assert.deepEqual(await reuse.json(), channel);

    const started = Promise.withResolvers();
    let polls = 0;
    t.mock.method(globalThis, "fetch", async (url, options) => {
        const response = await upstreamFetch(url, options);
        polls += 1;
        if (response.ok) started.resolve();
        return response;
    });

    const poller = new MegaphonePoller(baseUrl, 16);
    const stream = await poller.newUnboundedStream(async () => ({
        channelAddress: { consumer: channel.channelUuid, producer: "" },
        streamIds: ["new-message"],
    }));
    const received = firstValueFrom(stream.pipe(timeout(5000)));
    const message = { sender: channel.channelUuid, message: "ciao, città" };
    const send = async () => {
        await started.promise;
        const response = await upstreamFetch(`${baseUrl}/send/${room}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(message),
            signal: AbortSignal.timeout(5000),
        });
        assert.equal(response.status, 200);
        assert.equal((await response.json()).status, "ok");
    };

    const [event] = await Promise.all([received, send()]);
    assert.equal(event.sid, "new-message");
    assert.equal(event.body.room, room);
    assert.equal(event.body.sender, message.sender);
    assert.equal(event.body.message, message.message);
    assert.equal(polls, 1);
});
