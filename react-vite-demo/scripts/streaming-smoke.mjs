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

test("concurrent joins both receive the chat message through Nginx during their first polls", { timeout: 40000 }, async t => {
    const room = "smoke";
    const channels = await Promise.all([createRoomChannel(room), createRoomChannel(room)]);
    const [sender, recipient] = channels;
    assert.ok(sender.channelUuid);
    assert.ok(sender.participantId);
    assert.notEqual(sender.participantId, recipient.participantId);
    assert.ok(recipient.channelUuid);
    assert.notEqual(sender.channelUuid, recipient.channelUuid);

    for (const channel of channels) {
        const reuse = await upstreamFetch(`${baseUrl}/room/${room}`, {
            method: "POST",
            headers: { "use-channel": channel.channelUuid },
            signal: AbortSignal.timeout(5000),
        });
        assert.equal(reuse.status, 200, "both concurrently registered channels can be reused");
        assert.deepEqual(await reuse.json(), channel);
    }

    const stranger = await upstreamFetch(`${baseUrl}/send/${room}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sender: "unknown", message: "lost" }),
        signal: AbortSignal.timeout(5000),
    });
    assert.equal(stranger.status, 404, "a sender that has not joined is told to join again");

    const invalid = await upstreamFetch(`${baseUrl}/send/${room}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sender: sender.channelUuid, message: {} }),
        signal: AbortSignal.timeout(5000),
    });
    assert.equal(invalid.status, 400, "malformed messages must not reach the UI");

    const started = Promise.withResolvers();
    const polls = new Map();
    t.mock.method(globalThis, "fetch", async (url, options) => {
        const response = await upstreamFetch(url, options);
        if (response.ok) {
            polls.set(url, (polls.get(url) ?? 0) + 1);
            if (polls.size === channels.length) started.resolve();
        }
        return response;
    });

    const received = channels.map(async channel => {
        const poller = new MegaphonePoller(baseUrl, 16);
        const stream = await poller.newUnboundedStream(async () => ({
            channelAddress: { consumer: channel.channelUuid, producer: "" },
            streamIds: ["new-message"],
        }));
        return firstValueFrom(stream.pipe(timeout(5000)));
    });
    const message = { sender: sender.channelUuid, message: "ciao, città" };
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

    const [events] = await Promise.all([Promise.all(received), send()]);
    for (const event of events) {
        assert.equal(event.sid, "new-message");
        assert.equal(event.body.room, room);
        assert.equal(event.body.sender, sender.participantId);
        assert.notEqual(event.body.sender, sender.channelUuid);
        assert.equal(event.body.message, message.message);
    }
    for (const channel of channels) {
        assert.equal(polls.get(`${baseUrl}/read/${channel.channelUuid}`), 1);
    }
});
