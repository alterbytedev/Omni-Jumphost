/**
 * Colors words and addresses in the output of a terminal, as it streams by. Only plain text gets a color: what the host
 * colored itself keeps it, and a program that draws the whole screen (vim, top) is left alone. A word that arrives cut
 * in two parts is not seen.
 */
const RED = 31;
const GREEN = 32;
const CYAN = 36;

const BYTE = "(?:25[0-5]|2[0-4]\\d|1?\\d?\\d)";
const PATTERN = new RegExp(
  [
    `(?<ip>(?<![\\w.])(?:${BYTE}\\.){3}${BYTE}(?:/\\d{1,2})?(?!\\w|\\.\\d))`,
    // "0 input errors" is good news.
    "(?<bad>(?<![\\w-])(?<!\\b0 (?:input |output )?)(?:down|err-disabled|errors?|fail(?:s|ed|ure|ures)?|denied|refused|unreachable|timed out|timeout|critical|invalid)(?![\\w-]))",
    "(?<good>(?<![\\w-])(?:up|connected|success(?:ful|fully)?|established)(?![\\w-]))",
  ].join("|"),
  "gi",
);

const colorize = (text: string): string =>
  text.replace(PATTERN, (...args) => {
    const { ip, bad } = args.at(-1) as Record<string, string | undefined>;
    return `\x1b[${ip ? CYAN : bad ? RED : GREEN}m${args[0] as string}\x1b[39m`;
  });

/** One character for each byte, so that UTF-8 comes out as it went in. */
function toText(bytes: Uint8Array): string {
  let text = "";
  for (let at = 0; at < bytes.length; at += 0x8000) text += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return text;
}
const toBytes = (text: string): Uint8Array => Uint8Array.from(text, (letter) => letter.charCodeAt(0));

/** One for each terminal: it remembers where in an escape sequence and in which color the last part ended. */
export function createHighlighter() {
  let mode: "text" | "escape" | "csi" | "string" | "one" = "text";
  let params = "";
  let isForeground = false;
  let isBackground = false;
  let isInverse = false;
  /** The second screen, which editors and monitors draw on. */
  let isFullScreen = false;

  function applyColors() {
    const codes = params.split(";");
    for (let at = 0; at < codes.length; at++) {
      const code = Number.parseInt(codes[at] || "0", 10);
      if (code === 0) isForeground = isBackground = isInverse = false;
      else if (code === 7 || code === 27) isInverse = code === 7;
      else if ((code >= 30 && code <= 38) || (code >= 90 && code <= 97)) isForeground = true;
      else if (code === 39) isForeground = false;
      else if ((code >= 40 && code <= 48) || (code >= 100 && code <= 107)) isBackground = true;
      else if (code === 49) isBackground = false;
      // The numbers of a color of its own are not codes.
      if ((code === 38 || code === 48) && !codes[at].includes(":")) at += codes[at + 1] === "5" ? 2 : codes[at + 1] === "2" ? 4 : 0;
    }
  }

  function finishSequence(letter: string) {
    if (letter === "m" && !/^[<=>?]/.test(params)) applyColors();
    else if ((letter === "h" || letter === "l") && /^\?(?:47|1047|1049)$/.test(params)) isFullScreen = letter === "h";
  }

  return (bytes: Uint8Array, isOn: boolean): Uint8Array => {
    const input = toText(bytes);
    let out = "";
    let start = 0;
    const flush = (end: number) => {
      const part = input.slice(start, end);
      out += isOn && !isFullScreen && !isForeground && !isBackground && !isInverse ? colorize(part) : part;
      start = end;
    };
    for (let at = 0; at < input.length; at++) {
      const letter = input[at];
      if (mode === "text") {
        if (letter !== "\x1b") continue;
        flush(at);
        mode = "escape";
      } else if (mode === "escape") {
        if (letter === "[") [mode, params] = ["csi", ""];
        // Titles and the like, up to BEL or ESC \.
        else if ("]P^_X".includes(letter)) mode = "string";
        // A choice of characters has one more.
        else if ("()*+#%".includes(letter)) mode = "one";
        else {
          if (letter === "c") isForeground = isBackground = isInverse = isFullScreen = false;
          mode = "text";
        }
      } else if (mode === "csi") {
        if (letter >= "@" && letter <= "~") {
          finishSequence(letter);
          mode = "text";
        } else if (params.length < 64) params += letter;
      } else if (mode === "string") {
        if (letter === "\x07") mode = "text";
        else if (letter === "\x1b") mode = "escape";
      } else mode = "text";
      if (mode === "text") {
        out += input.slice(start, at + 1);
        start = at + 1;
      }
    }
    if (mode === "text") flush(input.length);
    else out += input.slice(start);
    return toBytes(out);
  };
}
