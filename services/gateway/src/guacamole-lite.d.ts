declare module "guacamole-lite" {
  import type { Server } from "node:http";
  export default class GuacamoleLite {
    constructor(
      wsOptions: { server: Server },
      guacdOptions: { host: string; port: number },
      clientOptions: { crypt: { cypher: string; key: Buffer }; log: { level: string } },
    );
  }
}
