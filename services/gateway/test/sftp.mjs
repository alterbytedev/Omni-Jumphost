// The gateway as SFTP client of the test server, run inside its container:
// docker compose exec -T -e PASSWORD="$TARGET_TEST_PASSWORD" gateway node --input-type=module - < test/sftp.mjs
import { createHash, randomBytes } from "node:crypto";
import { Client } from "ssh2";

const client = new Client();
const file = randomBytes(3 * 1024 * 1024);
const name = `/tmp/probe é ${randomBytes(4).toString("hex")}.bin`;
const hash = (data) => createHash("sha256").update(data).digest("hex");
const call = (run) => new Promise((done, fail) => run((error, result) => (error ? fail(error) : done(result))));

client.on("ready", async () => {
  const sftp = await call((back) => client.sftp(back));
  await call((back) => sftp.writeFile(name, file, back));
  console.log(`file upload ${JSON.stringify(name)}: ${(await call((back) => sftp.stat(name, back))).size} bytes`);
  const got = await call((back) => sftp.readFile(name, back));
  console.log(`file download ${JSON.stringify(name)}: ${got.length} bytes`);
  await call((back) => sftp.unlink(name, back));
  console.log(hash(got) === hash(file) ? "PASS  the same file came back" : "FAIL  another file came back");
  client.end();
});
client.connect({ host: "ssh-test", username: "demo", password: process.env.PASSWORD });
