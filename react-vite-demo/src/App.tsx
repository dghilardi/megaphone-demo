import React, { useEffect, useRef, useState } from 'react'
import { Subscription } from 'rxjs';
import { Message } from './components/Message';
import moment from 'moment';
import { MegaphonePoller } from 'megaphone-client';

interface ChatMessage {
  text: string,
  sent: boolean,
  ts: string,
}

interface ChatAppParams {
  room: string,
}

interface NewMessageBody {
  message: string,
  sender: string,
  timestamp: string,
}

const describeError = (err: unknown) => err instanceof Error ? err.message : String(err);

function ChatApp({ room }: ChatAppParams) {
  const [subscriptionId, setSubscriptionId] = useState<string>();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [error, setError] = useState<string>();
  const [message, setMessage] = useState<string>('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const log = useRef<HTMLDivElement>(null);

  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [messages]);

  useEffect(() => {
    const controller = new AbortController();
    const poller = new MegaphonePoller('', 100);
    let active = true;
    let subscription: Subscription | undefined;
    let participantId: string | undefined;

    poller.newUnboundedStream<NewMessageBody>(async channel => {
        const res = await fetch(`/room/${room}`, {
            method: 'POST',
            headers: {
                ...(channel ? { 'use-channel': channel } : {}),
            },
            signal: controller.signal,
        });
        if (!res.ok) throw new Error(`Joining room failed (HTTP ${res.status})`);
        const joined = await res.json();
        participantId = joined.participantId;
        if (active) setSubscriptionId(joined.channelUuid);

        return {
            channelAddress: { consumer: joined.channelUuid, producer: '' },
            streamIds: ['new-message'],
        };
    })
      .then(stream => {
        if (!active) return;
        subscription = stream.subscribe({
          // Functional update: a burst of messages must not overwrite each other.
          next: msg => setMessages(prev => [...prev, {
            text: msg.body?.message || '-',
            sent: msg.body?.sender === participantId,
            ts: moment(msg.ts).format('LT'),
          }]),
          error: err => { if (active) setError(describeError(err)); },
        });
      })
      .catch(err => { if (active && !controller.signal.aborted) setError(describeError(err)); });

    return () => {
      active = false;
      controller.abort();
      subscription?.unsubscribe();
    };
  }, [room, attempt]);

  const status = error ? 'error' : subscriptionId ? 'live' : 'connecting';
  const statusLabel = { connecting: 'Connecting', live: 'Live', error: 'Offline' }[status];

  const reconnect = () => {
    setError(undefined);
    setSendError(undefined);
    setSubscriptionId(undefined);
    setAttempt(n => n + 1);
  };

  const onSubmit: React.FormEventHandler<HTMLFormElement> = async (event) => {
    event.preventDefault();
    if (status !== 'live' || sending || !message.trim()) return;
    setSending(true);
    setSendError(undefined);
    try {
      const res = await fetch(`/send/${room}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, sender: subscriptionId }),
        signal: AbortSignal.timeout(10000),
      });
      if (res.status === 404) setError('Session expired');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      // Cleared only on success, so a failed message can be sent again.
      setMessage('');
    } catch (err) {
      setSendError(`Delivery not confirmed (${describeError(err)}). Check the chat before resending.`);
    } finally {
      setSending(false);
    }
  };

  return <div className="flex flex-col flex-grow w-full max-w-xl h-[min(36rem,calc(100vh-5rem))] bg-megaphone-panel border border-megaphone-line shadow-xl rounded-lg overflow-hidden">
    <header className="flex items-center gap-3 px-4 py-3 border-b border-megaphone-line">
      <img src="/icon.svg" alt="" width={32} height={32} />
      <div className="flex-grow">
        <p className="text-sm font-extrabold text-megaphone-text">Megaphone</p>
        <p className="text-xs text-megaphone-muted">Room #{room}</p>
      </div>
      <span role="status" className={`text-xs font-semibold ${status === 'live' ? 'text-megaphone-lime' : status === 'error' ? 'text-red-400' : 'text-megaphone-muted'}`}>● {statusLabel}</span>
    </header>

    <div ref={log} role="log" className="flex flex-col flex-grow h-0 p-4 overflow-auto">
      {status === 'connecting' && <p className="text-sm text-megaphone-muted">Connecting…</p>}
      {messages.map((msg, idx) => <Message key={idx} direction={msg.sent ? 'sent' : 'received'} message={msg.text} ts={msg.ts} />)}
    </div>

    <div className="border-t border-megaphone-line bg-megaphone-ink p-4">
      {(error || sendError) && <div role="alert" className="flex items-center justify-between gap-3 mb-2 text-sm text-red-400">
        <p className="min-w-0 break-words">{[error, sendError].filter(Boolean).join('. ')}</p>
        {error && <button type="button" onClick={reconnect} className="flex-shrink-0 rounded border border-megaphone-line px-3 py-1 text-megaphone-text">Reconnect</button>}
      </div>}
      <form onSubmit={onSubmit} className="flex gap-2">
        <label htmlFor="messageInput" className="sr-only">Message</label>
        <input
          id="messageInput"
          className="h-10 min-w-0 flex-grow rounded px-3 text-sm bg-megaphone-surface text-megaphone-text placeholder:text-megaphone-muted border border-megaphone-line focus:outline-none focus:border-megaphone-blue disabled:opacity-50"
          value={message}
          onChange={e => setMessage(e.target.value)}
          type="text"
          autoComplete="off"
          readOnly={sending}
          disabled={status !== 'live'}
          placeholder="Type your message…"
        />
        <button
          type="submit"
          disabled={status !== 'live' || sending || !message.trim()}
          className="h-10 rounded px-4 text-sm font-semibold bg-megaphone-blue text-white disabled:opacity-50"
        >
          {sending ? 'Sending…' : 'Send'}
        </button>
      </form>
    </div>
  </div>;
}

function App() {
  return (
    <div className="App flex flex-col items-center justify-center w-full min-h-screen bg-megaphone-ink text-megaphone-text p-4 sm:p-10">
      <ChatApp room="test" />
    </div>
  )
}

export default App
