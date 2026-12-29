# Results of M0

Step 1 of 7 is done: SSH, with a test server in a container. No real device was used yet.

Different from the M0 prompt: Rama chose on 29 December 2026 to build M0 on the Alterbyte kit. So there is a sign-in and the
database of the kit. The hosts still come from `.env`, and M0 adds no table.

## The eight questions

### 1. Do older switches and routers connect over SSH?

Open. Step 2.

### 2. Can guacamole-lite work with an opaque ticket, or is a small relay of our own simpler?

- **Answer:** yes, it can, but our own relay is simpler and safer. Advice: our own relay.
- **Evidence:** `node test/step1.mjs`, the same checks for both:

  | Check | guacamole-lite, adapted | Our own relay |
  | --- | --- | --- |
  | Ticket works once; refused at 31 seconds | pass | pass |
  | Password and address of the host not in the browser traffic (1,626 messages, both together) | pass | pass |
  | Password, gateway secret and tickets not in any log | pass | pass |
  | Terminal follows the window; nothing left on the server after Disconnect | pass | pass |

  By itself guacamole-lite 1.2.0 puts the settings in an encrypted token that the browser holds. To avoid
  that, the gateway redeems the ticket first, and then makes such a token inside its own process
  (`services/gateway/src/lite-relay.ts`). What stays wrong in the library:

  | Problem | How we know |
  | --- | --- |
  | A password with a letter such as é arrives broken, because settings are read as ASCII. We escape around it | `npm test` |
  | `processConnectionSettings` is not waited for, so the ticket cannot be redeemed there | Read in `Server.js` and `ClientConnection.js` |
  | The password stays in its session list while the session runs, and the log level DEBUG writes it out | Read in `Server.js` and `GuacdClient.js` |
  | The browser gets the connection id of guacd. Whoever has it and reaches guacd can join the session | Read in `GuacdClient.js` |
  | No place to look at instructions, which question 5 needs | Read in `Server.js` |

  Our own relay is `own-relay.ts` and `protocol.ts` in the same folder, about 150 lines, with only `ws` as a package.
- **Tested on:** container only
- **What it means for the PRD:** under "Gateway library", replace the last sentence with: "M0 chose a small relay of our own."

### 3. Does Chromium keep its sandbox in a container without root or extra capabilities?

Open. Step 5.

### 4. Is a web GUI over VNC smooth enough for daily work?

Open. Step 5.

### 5. Can the gateway see file names and sizes?

Open. Step 4.

### 6. Is a change record useful?

For Rama to answer: make one by hand for one switch, and ask five engineers how long it took to find the
change in their last incident.

- **Answer:**
- **Evidence:**

### 7. Do TFTP and active FTP work from a container?

Open. Step 6.

### 8. Does the temporary file server see the real IP address, and which port can SCP use?

Open. Step 7.

## Measurements

SSH to the test container, on one computer with 8 cores and 15 GB of memory. The browser ran on the same computer, so a
real network adds time. Container only.

| Milliseconds from click, 10 rounds: middle (lowest to highest) | guacamole-lite | Our own relay |
| --- | --- | --- |
| First picture from guacd | 520 (487 to 534) | 480 (454 to 550) |
| Prompt on the screen, so usable | 537 (504 to 549) | 491 (468 to 562) |

The ranges overlap, so this is no reason to choose one. The target of the PRD is 3 seconds. The very first connection after
a start took 2.8 seconds.

| Container (our own relay) | Idle | One session that waits | One session that prints `ls -la /etc` 6 times a second |
| --- | --- | --- | --- |
| guacd | 1.1 %, 51 MB | 0.1 %, 70 MB | 39 %, 71 MB |
| gateway | 0.0 %, 44 MB | 0.2 %, 49 MB | 3.1 %, 49 MB |
| caddy | 0.0 %, 18 MB | 0.1 %, 18 MB | 2.0 %, 18 MB |
| app | 0.0 %, 233 MB | 0.1 %, 234 MB | 0.0 %, 234 MB |
| db | 4.6 %, 35 MB | 2.6 %, 35 MB | 2.8 %, 35 MB |

How: `node test/measure.mjs`. The time runs from the click event until text is on the canvas. CPU is the average of five
samples of `docker stats`, where 100 % is one core; memory is the last sample, in MiB. "Idle" was measured
after earlier sessions, not after a fresh start.

## Other findings

- **guacd 1.6.0 is the newest release** (22 June 2025), and the security page lists nothing that is fixed later. Read on 29 December 2026.
- **Its image is old.** It was made in June 2025 on Alpine 3.18 with OpenSSL 1.1. Whether those still get security updates is not confirmed here. If not, the project has to build this image itself. Step 2 looks at it.
- **guacd runs** without root, without capabilities and with a read-only file system.
- **The browser client** `guacamole-common-js` 1.6.0 on npm is published by a person, not by Apache. All 35 modules in it are the same as in Apache's 1.6.0 source.
- **The host key is not checked yet.** guacd accepts any host when `host-key` is not set. So the network `targets` has no way out until step 2.
- **Not tested:** login with a private key, copy and paste, another browser than Chromium, and more than one session at once.
- **For M1:** the tickets are in the memory of the app. Several copies of the app need a table.
