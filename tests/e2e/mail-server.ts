import { createServer, type AddressInfo } from "node:net";

export const MAIL_PASSWORD = "right-password";

/** A mail server that keeps what it gets, and refuses every other password. */
export async function startMailServer() {
  const messages: string[] = [];
  const server = createServer((socket) => {
    let message: string | null = null;
    let rest = "";
    const answer = (line: string) => socket.write(`${line}\r\n`);
    socket.on("error", () => {});
    socket.on("data", (data) => {
      const lines = (rest + data.toString()).split("\r\n");
      rest = lines.pop()!;
      for (const line of lines) {
        if (message !== null) {
          if (line !== ".") message += `${line}\n`;
          else {
            messages.push(message);
            message = null;
            answer("250 Kept");
          }
        } else if (/^EHLO/i.test(line)) socket.write("250-localhost\r\n250 AUTH PLAIN\r\n");
        else if (/^AUTH PLAIN /i.test(line)) {
          const [, , password] = Buffer.from(line.slice(11), "base64").toString().split("\0");
          answer(password === MAIL_PASSWORD ? "235 Welcome" : "535 Wrong password");
        } else if (/^DATA/i.test(line)) {
          message = "";
          answer("354 Go on");
        } else answer(/^QUIT/i.test(line) ? "221 Bye" : "250 OK");
      }
    });
    answer("220 localhost");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { port: (server.address() as AddressInfo).port, messages, stop: () => server.close() };
}
