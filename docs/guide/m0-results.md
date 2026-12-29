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

## Which engine for which protocol

Assessed on 29 December 2026, before more is built on guacd. Status: **proposal, Rama decides**. The PRD now says that guacd carries
SSH, RDP and VNC.

### What was found

| Fact | Evidence |
| --- | --- |
| The official guacd 1.6.0 image stands on three parts without support: Alpine 3.18 (ended 9 May 2025), OpenSSL 1.1.1 (ended 11 September 2023) and FreeRDP 2 (the security page of FreeRDP only supports 3.x) | `/etc/os-release` and `apk info` in the image; release pages of Alpine, OpenSSL and FreeRDP |
| guacd 1.6.0 with FreeRDP 3.35.1 builds, but hangs without a message on every RDP connection | Own build on Alpine 3.23, tested with a server that requires NLA |
| guacd from the branch `staging/1.6.1` (commit `59fa92b`) with FreeRDP 3.35.1, Alpine 3.23 and OpenSSL 3.5 opens RDP with NLA, and refuses a wrong password | The same test. This version is not released yet |
| For SSH, guacd answers every failed handshake with "Aborted. See logs.", and has no setting to allow or refuse old algorithms | Test below; source of 1.6.0 |
| The IronRDP web client takes the username and password in the browser | `ConfigBuilder.ts` of IronRDP. This breaks the first rule of the PRD |

SSH against one algorithm at a time, with OpenSSH 9.2 as the server. "Works" means that the server logged the sign-in. Container only.

| The server only has | guacd 1.6.0 | `ssh2` 2.0.0 in Node.js |
| --- | --- | --- |
| Key exchange group1-sha1, group14-sha1 or group-exchange-sha1 | works | works |
| Cipher 3des-cbc, aes128-cbc or aes256-cbc | works | works |
| MAC hmac-sha1, hmac-sha1-96, hmac-md5 or hmac-md5-96 | works | works |
| Host key ssh-rsa of 1024 bits | works | works |
| All old at once, as an old switch | works | works |
| Host key ssh-dss | **fails**: "Aborted. See logs." | works |
| Key exchange sntrup761 | fails: "Aborted. See logs." | fails: "no matching key exchange algorithm" |
| MAC umac-64 | fails: "Aborted. See logs." | fails: "no matching C->S MAC" |

Not known: hosts whose group exchange only has 1024 bits. The test server did not offer it.

### The proposal

| Protocol | Engine | Why | Change course when |
| --- | --- | --- | --- |
| SSH, SFTP, SCP | **Our own**: `ssh2` in the gateway, `xterm.js` in the browser. Both MIT | Reaches more old devices, names the reason of a failure, and checks the host key in the same connection. The gateway handles the files itself, so it knows name, size and direction. The recording is text that can be searched. Output of a hostile host is not read by C code | A real device of Rama connects with OpenSSH but not with this |
| RDP | **guacd, built by us**: 1.6.1, FreeRDP 3 and a supported Alpine | Writing RDP ourselves is not realistic, and guacd keeps the password on the server | It does not open the real Windows server, or the drive or resizing fails there. Then: IronRDP in a Rust service of our own, on the server side, as Warpgate does |
| Web GUI (VNC) | **The same guacd** | It is there for RDP already, and gives the same recording | Too slow in step 5. Then: noVNC with a relay of our own |
| TFTP, FTP, file server | **Our own worker** | guacd cannot do this. No change to the PRD | |

The page, tickets, grants and gateway do not depend on the engine: the gateway chooses it by the type of the host.

What it costs: two kinds of recordings and two players, and an image of guacd that we have to build and update ourselves.
The second cost is there with any choice, unless the project ships the unsupported image.

### Order of the tests

What could still change the plan comes first: RDP to the real Windows server, then the web GUI, and only then the parts we write ourselves.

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
- **Its image has no support any more:** see [Which engine for which protocol](#which-engine-for-which-protocol).
- **guacd runs** without root, without capabilities and with a read-only file system.
- **The browser client** `guacamole-common-js` 1.6.0 on npm is published by a person, not by Apache. All 35 modules in it are the same as in Apache's 1.6.0 source.
- **The host key is not checked yet.** guacd accepts any host when `host-key` is not set. So the network `targets` has no way out until step 2.
- **Not tested:** login with a private key, copy and paste, another browser than Chromium, and more than one session at once.
- **For M1:** the tickets are in the memory of the app. Several copies of the app need a table.
