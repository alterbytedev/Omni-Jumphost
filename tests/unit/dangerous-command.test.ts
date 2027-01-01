import { describe, expect, it } from "vitest";
import { createBrake, isDangerous } from "@/lib/dangerous-command";

describe("dangerous commands", () => {
  it.each([
    "Core#reload", "Core# write erase", "Core(config-if)#shutdown", "root@web:~# rm -rf /var/www", "$ sudo rm -r -f build",
    "[root@db ~]# rm --recursive --force /data", "~$ cd /tmp && reboot", "admin@fw> request system reboot",
    "FGT # execute factoryreset", "<Huawei>reset saved-configuration", "[admin@MikroTik] > /system reset-configuration",
    "postgres=# drop table users;", "# dd if=/dev/zero of=/dev/sda", "Router#erase startup-config", "$ init 6",
  ])("stops %s", (line) => expect(isDangerous(line)).toBe(true));

  it.each([
    "Core#show reload cause", "Core#no shutdown", "$ rm -r build", "$ rm -f a.txt", "$ echo reboot", "$ cat reboot.log",
    "Core#show run | i shutdown", "$ systemctl status shutdown-helper", "$ ls /sbin/reboot",
  ])("lets %s pass", (line) => expect(isDangerous(line)).toBe(false));

  it("looks at the line on the screen when Enter is pressed", () => {
    const brake = createBrake();
    // From the history of the host: nothing of it was typed here.
    expect(brake("\x1b[A", () => "")).toBeNull();
    expect(brake("\r", () => "Core#reload")).toBe("Core#reload");
  });

  it("also knows what was typed before the host showed it", () => {
    const brake = createBrake();
    for (const key of "rebootx\x7f") brake(key, () => "");
    expect(brake("\r", () => "$ ")).toBe("reboot");
  });

  it("looks at every line of a paste", () => {
    expect(createBrake()("uptime\rrm -rf /srv\rdate\r", () => "$ ")).toBe("rm -rf /srv");
    expect(createBrake()("uptime\r", () => "$ ")).toBeNull();
  });
});
