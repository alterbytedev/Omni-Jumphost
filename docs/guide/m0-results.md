# Results of M0

Steps 1 to 4 of 7 are done with test servers in containers: SSH, old devices, RDP and file names. No real device was
used yet, so step 3 still needs a run against a real Windows server.

Different from the M0 prompt: Rama chose on 29 December 2026 to build M0 on the Alterbyte kit. So there is a sign-in and the
database of the kit, and its sidebar shows the hosts. They came from `.env`; since 30 December 2026 they are in the database.

## The eight questions

### 1. Do older switches and routers connect over SSH?

- **Answer:** yes for the old algorithms that we could test. Open for real devices, until Rama tried them.
- **Evidence:** `node test/ssh.mjs` and `npm test`:

  | The server only has | What happens |
  | --- | --- |
  | group1-sha1, ssh-rsa of 1024 bits, 3des-cbc, hmac-sha1 | Opens, with a warning that names the old algorithms |
  | A DSA host key (ssh-dss) | Opens, with the same warning. guacd cannot do this |
  | The first one again, without permission for old algorithms | "No common key exchange. The host only has: diffie-hellman-group1-sha1. That is old and less safe. An admin can allow old algorithms for this host." |
  | Key exchange sntrup761 | "No common key exchange. The host only has: sntrup761x25519-sha512@openssh.com." |
  | MAC umac-64 | "No common MAC. The host only has: umac-64@openssh.com." |
  | A closed port | "Port 2299 of this host is closed." |
  | Another host key than last time | Refused before the password is sent, with the old and the new fingerprint |

  When several parts do not fit, the message names the first one, because the handshake stops there.
- **Tested on:** container only (OpenSSH 9.2 and 10.0, and the server of `ssh2`)
- **What it means for the PRD:** SSH does not go through guacd, see [Which engine for which protocol](#which-engine-for-which-protocol).
  Keep "allow old algorithms" as a choice for each host.

Old algorithms that our SSH engine supports, from `services/gateway/src/algorithms.ts`: key exchange group-exchange-sha1, group14-sha1 and
group1-sha1; host keys ssh-rsa and ssh-dss; ciphers aes256-cbc, aes192-cbc, aes128-cbc and 3des-cbc; MACs hmac-sha1-96, hmac-md5, hmac-md5-96 and
hmac-ripemd160. "Old" means that OpenSSH does not offer it by itself any more. So hmac-sha1 is always on. A group
exchange with less than 2048 bits is refused, also when old algorithms are allowed.

The prompt also asks for the old algorithms of the guacd 1.6.0 image (libssh2 1.11.1): the same three key exchanges; host key ssh-rsa but **not ssh-dss**;
ciphers aes256-cbc, rijndael-cbc, aes192-cbc, aes128-cbc, blowfish-cbc, arcfour128, arcfour, cast128-cbc and 3des-cbc; MACs hmac-sha1, hmac-sha1-96, hmac-md5,
hmac-md5-96 and hmac-ripemd160. Found by letting guacd connect to a server that only writes down the list guacd offers in the first
message of the handshake.

### 2. Can guacamole-lite work with an opaque ticket, or is a small relay of our own simpler?

- **Answer:** yes, it can, but our own relay is simpler and safer. Advice: our own relay.
- **Evidence:** a browser test with the same checks for both. The code of this comparison is in commit `a067236`; guacamole-lite is gone since then:

  | Check | guacamole-lite, adapted | Our own relay |
  | --- | --- | --- |
  | Ticket works once; refused at 31 seconds | pass | pass |
  | Password and address of the host not in the browser traffic (1,626 messages, both together) | pass | pass |
  | Password, gateway secret and tickets not in any log | pass | pass |
  | Terminal follows the window; nothing left on the server after Disconnect | pass | pass |

  By itself guacamole-lite 1.2.0 puts the settings in an encrypted token that the browser holds. To avoid
  that, the gateway redeems the ticket first, and then makes such a token inside its own process. What stays wrong in the library:

  | Problem | How we know |
  | --- | --- |
  | A password with a letter such as é arrives broken, because settings are read as ASCII. We escape around it | A unit test |
  | `processConnectionSettings` is not waited for, so the ticket cannot be redeemed there | Read in `Server.js` and `ClientConnection.js` |
  | The password stays in its session list while the session runs, and the log level DEBUG writes it out | Read in `Server.js` and `GuacdClient.js` |
  | The browser gets the connection id of guacd. Whoever has it and reaches guacd can join the session | Read in `GuacdClient.js` |
  | No place to look at instructions, which question 5 needs | Read in `Server.js` |

  Our own relay was about 150 lines, with only `ws` as a package. It comes back with RDP in step 3, because SSH does not need it.
- **Tested on:** container only
- **What it means for the PRD:** under "Gateway library", replace the last sentence with: "M0 chose a small relay of our own."

### 3. Does Chromium keep its sandbox in a container without root or extra capabilities?

- **Answer:** yes, without root, capabilities or `--no-sandbox`, but not with Docker's own seccomp profile. The
  browser container gets that profile plus four calls that the sandbox needs: `clone`, `unshare`, `setns` and `chroot`
  (`services/browser-runner/seccomp.json`).
- **Evidence:** `sh services/browser-runner/test/browser-net.sh`: no `--no-sandbox`, and a renderer in a user namespace
  of its own.
- **Tested on:** container, Debian 13 with Chromium of Debian
- **What it means for the PRD:** SEC-6 should name the seccomp profile.

### 4. Is a web GUI over VNC smooth enough for daily work?

Open. Step 5.

### 5. Can the gateway see file names and sizes?

- **Answer:** yes for files between the browser and the jump host, over the RDP drive and over SFTP. It does not see what
  the host does with a file on the drive.
- **Evidence:** `node test/rdp.mjs`, `test/sftp.mjs` and `npm test`. The log of the gateway:

  ```text
  file upload "up 1f0c9a2e é.bin": 3145728 bytes
  file upload "\\put 5b1d77c0.txt": 10 bytes
  file download "\\put 5b1d77c0.txt": 10 bytes
  ```

  | Way of a file over RDP | Instruction | Used by the page |
  | --- | --- | --- |
  | **Upload** | `file` from the browser | yes |
  | Folder `Download` on the host | `file` from guacd | yes, not tried: needs Windows |
  | Writing a file of the drive | `put` from the browser | no |
  | Reading a file of the drive | `get` from the browser, `body` from guacd | no |

  A file is named with its size once its last part passed, and as "stopped" or "not finished" when it did not arrive.

  SFTP is not on the page yet. The test makes the gateway the SFTP client of `ssh-test` and moves 3 MB both ways: as
  client, the gateway has name, size and direction by itself.
- **Tested on:** container only
- **What it means for the PRD:** for FR-19 add: "The log holds files between the laptop and the jump host. A copy that
  the host makes between the RDP drive and its own disks is not seen. Files that are typed as a command in a terminal,
  such as `scp` on the host, are not seen either." The log also needs the person: the answer of the app to the gateway
  holds no user yet. The gateway must refuse `put` and `get` when the folder does not allow that direction, since a
  person can send them without a button.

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

Decided by Rama on 29 December 2026, before more was built on guacd. The PRD still says that guacd carries SSH, RDP and VNC.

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

### The decision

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

## RDP

Step 3 of the prompt. **Container only,** none of this is Windows. There are two test servers: `rdp-test` is `freerdp-shadow` of FreeRDP 3 (NLA,
keeps its screen of 1024x768), `xrdp-test` is xrdp 0.10.1 (TLS, follows the screen size of the browser).

| Check, `node test/rdp.mjs` and `npm test` | Result |
| --- | --- |
| Sign-in with NLA and with TLS, the picture, typing | works |
| The screen size follows the browser window, larger and smaller | works with xrdp. One run of four did not follow, cause not found |
| Upload of a file of 3 MB to the drive, compared by its checksum | works |
| The drive of a session is empty after it ends | works |
| A wrong password | "The host did not accept the username or password." |
| Another certificate than last time | Refused before guacd gets the password, with both fingerprints |
| A server without TLS and NLA; a port that is not RDP | Refused with the reason |
| Password, address and tickets in the browser traffic and logs | not found |

**Not tested, because neither test server can:** that Windows shows the drive Jumphost, that a file can be read or
written there, download through the folder `Download`, sound and printing (both off or unused), and letters such as é.
The browser sends é to the gateway; both test servers drop it.

**Faults found on the way, all fixed:**

- The status said "Connected" before the host accepted the password, because `guacamole-common-js` calls itself connected
  as soon as guacd answers. Now the page waits for the screen of the host.
- An upload of more than a few seconds broke the session: the library may only start sending after the first answer.
- An upload ran at about 90 KB a second through the domain name, one part of 6 KB for each round trip. With 32 parts on
  their way, 1 MB takes 4 seconds instead of 12.

**Behaviour of `freerdp-shadow`, not of our gateway:** it keeps its own screen size, and then parts of the picture can stay
black (guacd commit `59fa92b`). It also sends pictures without a pause to every client, also to `xfreerdp`, so guacd
used more than one core while nothing moved. With xrdp the picture is whole and guacd rests.

## Measurements

SSH to the test containers, on one computer with 8 cores and 15 GB of memory. The browser ran on the same computer, so a
real network adds time. Container only.

| Milliseconds from click to the prompt, 10 rounds | Middle | Lowest to highest |
| --- | --- | --- |
| Test server | 482 | 457 to 512 |
| Old switch, all old algorithms | 561 | 529 to 579 |

The target of the PRD is 3 seconds. The first connection after a start took about 1 second.

| Container | Idle | One session that waits | One session that prints `ls -la /etc` 6 times a second |
| --- | --- | --- | --- |
| gateway | 0.0 %, 57 MB | 0.0 %, 57 MB | 1.1 %, 57 MB |
| caddy | 0.0 %, 26 MB | 0.0 %, 26 MB | 0.6 %, 26 MB |
| app | 4.6 %, 249 MB | 0.1 %, 267 MB | 0.0 %, 267 MB |
| db | 2.4 %, 21 MB | 4.1 %, 21 MB | 4.2 %, 21 MB |

With guacd, in step 1, the same session took 491 ms, but the last column was 39 % and 71 MB for guacd plus 3.1 % and 49 MB for the gateway.
There the server draws the letters, here the browser does.

How: `node test/measure.mjs`. The time runs from the click event until the prompt is on the screen. CPU is the average of five
samples of `docker stats`, where 100 % is one core; memory is the last sample, in MiB. "Idle" was measured
after earlier sessions, not after a fresh start.

### RDP, and the same way for SSH

Later runs went through a domain name with a tunnel to this computer, so the times are higher than above. The RDP server is
xrdp. Container only.

| Milliseconds from click to a usable screen, 10 rounds | Middle | Lowest to highest |
| --- | --- | --- |
| RDP, xrdp test server | 968 | 760 to 1100 |
| SSH test server | 878 | 812 to 1096 |
| Old switch | 913 | 826 to 1374 |

| Container | One RDP session that waits | One RDP session while its terminal prints |
| --- | --- | --- |
| guacd | 0.1 %, 36 MB | 1.1 %, 38 MB |
| gateway | 0.1 %, 47 MB | 0.1 %, 48 MB |

**Measure again with the real Windows server:** a desktop of Windows draws more than a terminal.

## Other findings

- **guacd 1.6.0 is the newest release** (22 June 2025), and the security page lists nothing that is fixed later. Read on 29 December 2026.
- **Its image has no support any more:** see [Which engine for which protocol](#which-engine-for-which-protocol).
- **guacd for RDP is built by us** in `services/gateway/guacd`: 71.6 MB, without SSH and VNC for now. Its sources and FreeRDP are fixed by commit.
- **The drive of RDP** shows that question 5 has a place to look: each uploaded file passes the gateway with its name, and lands in a folder that the gateway owns. Step 4 proves it.
- **guacd runs** without root, without capabilities and with a read-only file system. So does our gateway, except for its volume with host keys.
- **The browser client** `guacamole-common-js` 1.6.0 on npm is published by a person, not by Apache. All 35 modules in it are the same as in Apache's 1.6.0 source.
- **The password is tried once per connection.** The gateway asks which ways the host has, and uses one, so a wrong password does not lock the account sooner.
- **Not tested:** login with a private key, copy and paste, another browser than Chromium, and more than one session at once.
- **For M1:** the tickets are in the memory of the app. Several copies of the app need a table.
- **For M1:** one key is saved for each host. A device that gets a second, newer type of key after an update looks like a changed key. OpenSSH then first asks for the type it knows.
- **For M1:** the terminal takes every key, also Tab. People who only use a keyboard need a way out of it.
