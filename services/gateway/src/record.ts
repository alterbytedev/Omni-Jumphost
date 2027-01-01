/**
 * The recording of one terminal: what the host printed and what the person typed, sent to the app in parts. What is
 * typed after a question for a password is left out.
 */
import { StringDecoder } from "node:string_decoder";

/** Milliseconds since the start, what it is (`o` printed, `i` typed, `r` size as `80x24`), and the text. */
export type RecordedEvent = [number, "o" | "i" | "r", string];
export type Recorder = ReturnType<typeof createRecorder>;

const FLUSH_MS = 2000;
const PART = 32 * 1024;
/** Of one session. More is not kept. */
export const MOST_RECORDED = 5 * 1024 * 1024;
const ASKS_SECRET = /(password|passphrase|passcode|secret|\bpin\b|token|verification code)[^\n\r]{0,60}[:?]\s*$/i;

export function createRecorder(send: (part: { seq: number; events: RecordedEvent[]; truncated: boolean }) => Promise<void>, log: (text: string) => void) {
  const start = Date.now();
  const decoders = { o: new StringDecoder("utf8"), i: new StringDecoder("utf8") };
  let events: RecordedEvent[] = [];
  let waiting = 0;
  let total = 0;
  let seq = 0;
  let printed = "";
  let hidden = false;
  let full = false;
  let live = false;
  let timer: NodeJS.Timeout | undefined;
  // One after the other, so the parts arrive in order.
  let sending = Promise.resolve();

  function flush(): Promise<void> {
    clearTimeout(timer);
    timer = undefined;
    if (!live || !events.length) return sending;
    const part = { seq: seq++, events, truncated: full };
    events = [];
    waiting = 0;
    sending = sending.then(() => send(part)).catch((error: Error) => log(`part of the recording lost: ${error.message}`));
    return sending;
  }

  function add(kind: RecordedEvent[1], text: string): void {
    if (full || !text) return;
    if (total + text.length > MOST_RECORDED) {
      full = true;
      text = "\r\n[The rest of this session was not recorded: it is too long.]\r\n";
      kind = "o";
    }
    total += text.length;
    waiting += text.length;
    events.push([Date.now() - start, kind, text]);
    if (waiting >= PART || full) void flush();
    else timer ??= setTimeout(() => void flush(), FLUSH_MS).unref();
  }

  return {
    output(data: Buffer): void {
      const text = decoders.o.write(data);
      printed = (printed + text).slice(-120);
      add("o", text);
    },
    input(data: Buffer): void {
      let text = decoders.i.write(data);
      if (!hidden && ASKS_SECRET.test(printed)) {
        hidden = true;
        add("i", "[hidden]");
      }
      if (hidden) {
        const enter = text.search(/[\r\n\u0003]/);
        if (enter === -1) return;
        hidden = false;
        printed = "";
        text = text.slice(enter);
      }
      add("i", text);
    },
    size(cols: number, rows: number): void {
      add("r", `${cols}x${rows}`);
    },
    /** Nothing leaves before the session is connected: one that never started has nothing to watch. */
    start(): void {
      live = true;
      void flush();
    },
    end: flush,
  };
}
