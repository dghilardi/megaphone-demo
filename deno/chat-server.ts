#! /usr/bin/env -S deno run --allow-net --allow-env

import { Application, Router } from 'https://deno.land/x/oak@v12.6.1/mod.ts';

interface ChannelParams {
  participantId: string,
  agentName: string,
  producerAddress: string,
  consumerAddress: string,
}

interface ChanCreateRes {
  consumerAddress: string, 
  producerAddress: string,
}

interface WriteBatchResDto {
  failures: MessageDeliveryFailure[],
}

interface MessageDeliveryFailure {
  channel: string,
  index: number,
  reason: string,
}

const megaphoneUrl = Deno.env.get("MEGAPHONE_URL") || 'http://localhost:3000';
const megaphoneAgentUrlTemplate = Deno.env.get("MEGAPHONE_AGENT_URL") || 'http://localhost:3000';
const port = 3040;
const app = new Application();

const rooms = new Map<string, ChannelParams[]>();

const router = new Router();

async function createChannel(): Promise<{ consumerAddress: string, producerAddress: string }> {
  const url = `${megaphoneUrl}/create`;
  const { consumerAddress, producerAddress }: ChanCreateRes = await fetch(url, { method: 'POST' })
    .then((resp) => {
      if (!resp.ok) {
        throw new Error(`[${url}] HTTP status code: ${resp.status}`);
      }
      return resp.json();
    });

  return { consumerAddress, producerAddress };
}

router.post('/room/:room', async (ctx) => {
  const room = ctx.params.room;
  const requestedChannel = ctx.request.headers.get('use-channel');
  if (requestedChannel) {
    const existing = rooms.get(room)?.find(channel => channel.consumerAddress === requestedChannel);
    if (!existing) {
      ctx.response.status = 404;
      ctx.response.body = { status: 'NOT_FOUND' };
      return;
    }
    ctx.response.body = { channelUuid: existing.consumerAddress, participantId: existing.participantId, agentName: existing.agentName };
    return;
  }

  const { consumerAddress, producerAddress } = await createChannel();
  const agentName = consumerAddress.split('.')[0];
  const channel = { participantId: crypto.randomUUID(), producerAddress, consumerAddress, agentName };
  const subscriptions = rooms.get(room) ?? [];
  subscriptions.push(channel);
  rooms.set(room, subscriptions);
  ctx.response.body = { channelUuid: consumerAddress, participantId: channel.participantId, agentName };
});

router.post('/send/:room', async (ctx) => {
  const room = ctx.params.room;
  const req = await ctx.request.body({ type: 'json' }).value;
  if (typeof req?.message !== 'string' || !req.message.trim()) {
    ctx.response.status = 400;
    ctx.response.body = { status: 'INVALID_MESSAGE' };
    return;
  }
  const subscriptions = rooms.get(room) ?? [];
  // A sender unknown to the room (e.g. after a backend restart) has to join again.
  const sender = subscriptions.find(channel => channel.consumerAddress === req.sender);
  if (!sender) {
    ctx.response.status = 404;
    ctx.response.body = { status: 'NOT_FOUND' };
    return;
  }
  const timestamp = new Date().toISOString();

  const goneChannels = new Set<string>();
  let failed = false;
  const groupedSubs = subscriptions
    .reduce((acc, current) => {
      if (acc[current.agentName]) {
        acc[current.agentName] = [...acc[current.agentName], current];
      } else {
        acc[current.agentName] = [current];
      }
      return acc;
    }, {} as Record<string, ChannelParams[]>)
  const promises = Object.entries(groupedSubs)
    .map(async ([agentName, channels]) => {
      try {
        const res = await fetch(`${megaphoneAgentUrlTemplate.replace('%agentName%', agentName)}/write-batch`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            channels: channels.map(channelParams => channelParams.producerAddress),
            messages: [{
              streamId: 'new-message',
              body: {
                room,
                // A channel address is private to the reader. Broadcast only a public ID.
                sender: sender.participantId,
                timestamp,
                message: req.message,
              }
            }]
          }),
        });
        if (res.status === 404) {
          console.warn(`agent ${agentName} not found`);
          await res.body?.cancel();
          channels.forEach(channel => goneChannels.add(channel.producerAddress));
          return;
        }
        if (!res.ok) {
          await res.body?.cancel();
          throw new Error(`HTTP status code: ${res.status}`);
        }
        const { failures }: WriteBatchResDto = await res.json();
        for (const { channel, reason } of failures) {
          if (reason === 'NOT_FOUND') {
            goneChannels.add(channel);
          } else {
            // Do not discard a subscription when a full channel times out.
            failed = true;
            console.warn(`delivery through ${agentName} failed: ${reason}`);
          }
        }
      } catch (err) {
        console.error(`write-batch to ${agentName} failed`, err);
        failed = true;
      }
    });

  await Promise.all(promises);
  if (goneChannels.size) {
    // Preserve participants who joined while the batch was in flight.
    rooms.set(room, (rooms.get(room) ?? []).filter(c => !goneChannels.has(c.producerAddress)));
  }

  if (!rooms.get(room)?.some(channel => channel.consumerAddress === req.sender)) {
    ctx.response.status = 404;
    ctx.response.body = { status: 'NOT_FOUND' };
  } else if (failed) {
    ctx.response.status = 502;
    ctx.response.body = { status: 'DELIVERY_FAILED' };
  } else {
    ctx.response.body = { status: 'ok' };
  }
});

app.use(router.allowedMethods());
app.use(router.routes());

app.addEventListener('listen', () => {
  console.log(`Listening on: localhost:${port}`);
});

await app.listen({ port });
