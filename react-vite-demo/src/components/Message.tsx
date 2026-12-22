export interface MessageArgs {
    direction: 'sent' | 'received',
    message: string,
    ts: string,
}

export function Message({ direction, message, ts }: MessageArgs) {
    const sent = direction === 'sent';
    return <div className={`flex flex-col mt-2 max-w-[80%] ${sent ? 'self-end items-end' : 'self-start items-start'}`}>
        <span className="text-xs font-semibold text-megaphone-muted">{sent ? 'You' : 'Peer'}</span>
        <div className={`max-w-full p-3 rounded-lg ${sent ? 'bg-megaphone-blue text-white' : 'bg-megaphone-surface border border-megaphone-line text-megaphone-text'}`}>
            <p className="text-sm [overflow-wrap:anywhere]">{message}</p>
        </div>
        <span className="text-xs text-megaphone-muted leading-none">{ts}</span>
    </div>;
}
