import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowUp, CalendarDays, ChevronRight, History, MessageCirclePlus,
  Minus, Plus, RefreshCw, SquarePen, Stethoscope, X, type LucideIcon } from 'lucide-react';
import { assistant, labels, mergeSession, type HistoryPage, type Session } from './assistant';
import { ChatAnswer, Divider } from './ChatAnswer';
import { paymentView } from '../../utils/appointmentPaymentStatus';
import './booking-chat.css';

const suggestions: [LucideIcon, string][] = [
  [CalendarDays, 'Tìm ca khám sáng mai'],
  [Stethoscope, 'Chọn chuyên khoa'],
];

function Welcome({ send }: { send: (text: string) => void }) {
  return <div className="bc-welcome">
    <div className="bc-art"><CalendarDays size={42} strokeWidth={1.6}/><Plus size={22}/></div>
    <h3>Bạn muốn khám khi nào?</h3>
    <p>Cho tôi biết ngày khám, chuyên khoa hoặc bác sĩ bạn muốn gặp để tìm ca phù hợp.</p>
    {suggestions.map(([Icon, text]) => <button key={text} onClick={() => send(text)}>
      <Icon size={18}/>{text}<ChevronRight size={16}/>
    </button>)}
  </div>;
}

function EndNotice() {
  return <Divider hint="Bạn có thể xem lại nội dung trong lịch sử.">Phiên đặt lịch đã kết thúc</Divider>;
}

export default function BookingChat() {
  const [open, setOpen] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [history, setHistory] = useState<HistoryPage | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState('');
  const [busy, setBusy] = useState(false);
  const [boundary, setBoundary] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState<(() => void) | null>(null);
  const lock = useRef(false);
  const revision = useRef(0);
  const container = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const prepend = useRef(0);
  const ended = session && !session.active;
  const id = session?.conversationId;
  const pending = session?.active && session.status === 'PENDING_PAYMENT';
  const appointment = session?.current?.appointment;
  const payment = pending && appointment ? paymentView(appointment) : null;
  const paymentLabel = payment === 'processing' || payment === 'verifying' ? 'Đang đối soát'
    : payment === 'refund' ? 'Đang chờ hoàn tiền'
      : payment === 'refunded' ? 'Đã hoàn tiền'
        : payment === 'unavailable' ? 'Chưa thể xác minh' : null;

  async function run(operation: () => Promise<void>, message = '') {
    if (lock.current) return;
    lock.current = true;
    revision.current++;
    setError('');
    setRetry(null);
    setBusy(true);
    setSending(message);
    try {
      await operation();
    } catch (err) {
      const status = (err as {response?: {status?: number}}).response?.status;
      const stale = status === 409 || status === 404;
      setError(stale ? 'Phiên đã thay đổi. Tải lại để xem thông tin mới nhất.'
        : 'Chưa thể kết nối với trợ lý. Vui lòng thử lại.');
      setRetry(() => stale ? () => run(async () => {
        const latest = status === 409 && session ? await assistant.load(session.conversationId) : await assistant.active();
        show(latest);
      }) : () => run(operation, message));
    } finally {
      lock.current = false;
      setBusy(false);
      setSending('');
    }
  }

  function show(next: Session | null, separator = false) {
    setBoundary(separator);
    setHistory(null);
    setSession(next);
    setDraft('');
  }

  function restore() {
    void run(async () => show(await assistant.active()));
  }

  function openChat() {
    setOpen(true);
    if (retry) return;
    if (session) {
      void run(async () => {
        const fresh = await assistant.load(session.conversationId);
        setSession(mergeSession(session, fresh));
      });
    } else restore();
  }

  function minimize() {
    setOpen(false);
    requestAnimationFrame(() => launcher.current?.focus());
  }

  function start() {
    const requestId = crypto.randomUUID();
    void run(async () => show(await assistant.start(requestId), Boolean(session?.turns.length)));
  }

  function closeSession() {
    if (session) void run(async () => show(await assistant.close(session)));
  }

  function send(text: string) {
    const message = text.trim();
    if (!message || ended || lock.current) return;
    const messageId = crypto.randomUUID();
    setDraft('');
    void run(async () => {
      const next = await assistant.send(session, message, messageId);
      show(next, id !== undefined && id !== next.conversationId);
    }, message);
  }

  function list(page = 0) {
    void run(async () => {
      const data = await assistant.list(page);
      setHistory(page && history ? { ...data, sessions: [...history.sessions, ...data.sessions] } : data);
    });
  }

  function older() {
    if (!session) return;
    void run(async () => {
      const page = await assistant.load(session.conversationId, session.turns[0].version);
      prepend.current = container.current?.scrollHeight ?? 0;
      setSession({ ...session, turns: [...page.turns, ...session.turns], hasMore: page.hasMore });
    });
  }

  useEffect(() => {
    if (!open || history || !id || !pending || busy) return;
    let disposed = false;
    let running = false;
    const current = revision.current;
    async function sync() {
      if (!id || running || document.hidden || lock.current) return;
      running = true;
      try {
        const fresh = await assistant.load(id);
        if (!disposed && current === revision.current) {
          setSession(prev => mergeSession(prev, fresh));
          setError('');
        }
      } catch {
        if (!disposed && current === revision.current) setError('Chưa cập nhật được thanh toán. Đang thử lại…');
      } finally {
        running = false;
      }
    }
    const timer = window.setInterval(sync, 5000);
    document.addEventListener('visibilitychange', sync);
    return () => {
      disposed = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [id, pending, busy, open, history]);

  const count = session?.turns.length;
  useLayoutEffect(() => {
    const el = container.current;
    if (!el || history) return;
    el.scrollTop = el.scrollHeight - prepend.current;
    prepend.current = 0;
  }, [open, history, id, count, sending, session?.version]);

  useEffect(() => {
    if (open && !busy && !history && !ended && matchMedia('(pointer:fine)').matches) input.current?.focus();
  }, [open, busy, history, ended]);

  if (!open) return <button className="bc-launch" ref={launcher} onClick={openChat} aria-label="Mở trợ lý đặt lịch">
    <MessageCirclePlus size={23}/> <span>Trợ lý đặt lịch</span>
  </button>;

  return <section className="bc-panel" aria-label="Trợ lý đặt lịch" role="dialog"
    onKeyDown={event => { if (event.key === 'Escape') minimize(); }}>
    <header>
      {history ? <button aria-label="Quay lại" onClick={() => setHistory(null)}><ArrowLeft/></button>
        : <div className="bc-logo"><MessageCirclePlus size={23}/></div>}
      <div><h2>{history ? 'Lịch sử trò chuyện' : 'Trợ lý đặt lịch'}</h2>
        <small>{history ? 'Các phiên của bạn' : session ? paymentLabel ?? labels[session.status] : 'Hỗ trợ đặt lịch khám'}</small>
      </div>
      {!history && <button aria-label="Lịch sử" title="Lịch sử" disabled={busy} onClick={() => list()}><History/></button>}
      <button aria-label="Phiên mới" title="Phiên mới" disabled={busy} onClick={start}><SquarePen/></button>
      <button aria-label="Thu nhỏ" title="Thu nhỏ" onClick={minimize}><Minus/></button>
    </header>
    <div className="bc-feed" ref={container} data-lenis-prevent="">
      {history ? <>
        {!history.sessions.length && <p className="bc-muted">Bạn chưa có cuộc trò chuyện nào.</p>}
        {history.sessions.map(item => <button className="bc-record" key={item.conversationId} disabled={busy}
          onClick={() => run(async () => show(await assistant.load(item.conversationId)))}>
          <History size={18}/><span><b>{labels[item.status]}</b>
            <small>{new Date(item.updatedAt + 'Z').toLocaleString('vi-VN')}</small></span>
          {item.active && <em>Đang mở</em>}<ChevronRight size={16}/>
        </button>)}
        {history.hasMore && <button className="bc-more" disabled={busy} onClick={() => list(history.sessions.length / 20)}>Xem thêm</button>}
      </> : <>
        {session?.hasMore && <button className="bc-more" disabled={busy} onClick={older}>Xem tin nhắn trước</button>}
        {boundary && <EndNotice/>}
        {!count && !busy && !ended && !retry && <Welcome send={send}/>}
        <div role="log" aria-label="Tin nhắn">
          {session?.turns.map((turn, index) => {
            const last = turn.version === session.version;
            const answer = last && session.current ? session.current : turn.response;
            return <div key={turn.version}>
              {turn.message && <p className="bc-user">{turn.message}</p>}
              {answer.status === 'PAYMENT_EXPIRED' && session.turns[index - 1]?.response.status !== 'PAYMENT_EXPIRED' && <Divider hint="Bạn có thể tìm lại ca trong phiên này.">Đã hết hạn giữ chỗ</Divider>}
              <fieldset disabled={busy || !!retry}>
                <ChatAnswer answer={answer} current={last && session.active} send={send} close={closeSession}/>
              </fieldset>
            </div>;
          })}
          {sending && <p className="bc-user">{sending}</p>}
          {busy && <div aria-label="Đang trả lời" className="bc-typing"><i/><i/><i/></div>}
          {ended && <EndNotice/>}
        </div>
      </>}
    </div>
    {error && <div className="bc-error" role="alert">{error}
      {retry && <button onClick={retry}><RefreshCw size={14}/>Thử lại</button>}
    </div>}
    {!history && <footer>
      {ended ? <button className="bc-primary" disabled={busy || !!retry} onClick={start}><Plus size={17}/> Đặt lịch mới</button>
        : <form onSubmit={e => { e.preventDefault(); send(draft); }}>
          <textarea ref={input} rows={1} value={draft} aria-label="Tin nhắn" placeholder="Nhập tin nhắn…"
            maxLength={session?.current?.status === 'ASK_SYMPTOMS' ? 4000 : 2000}
            onChange={e => setDraft(e.target.value)} disabled={busy || !!retry}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault(); send(draft);
              }
            }}/>
          <button disabled={!draft.trim() || busy || !!retry} aria-label="Gửi"><ArrowUp size={20}/></button>
        </form>}
      {session?.active && session.status !== 'PAYMENT_EXPIRED' && <button className="bc-close" disabled={busy || !!retry} title="Đóng chat, giữ nguyên lịch đã đặt"
        onClick={closeSession}>
        <X size={13}/> Kết thúc phiên
      </button>}
    </footer>}
  </section>;
}
