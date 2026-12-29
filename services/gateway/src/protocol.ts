/** Guacamole protocol: elements are "<length>.<value>", joined by "," and ended by ";". */

export function encode(...elements: (string | number)[]): string {
  // The length counts Unicode code points, not UTF-16 units.
  return elements.map((e) => { const s = String(e); return `${[...s].length}.${s}`; }).join(",") + ";";
}

export type Instruction = { raw: string; opcode: string; args: string[] };

const MAX_ELEMENT = 1024 * 1024;

/** Cuts a stream of text into whole instructions. Text may arrive in any pieces. */
export class InstructionReader {
  #buffer = "";
  #position = 0; // start of the element to read next
  #elements: string[] = [];

  push(text: string): Instruction[] {
    this.#buffer += text;
    const done: Instruction[] = [];
    for (;;) {
      const dot = this.#buffer.indexOf(".", this.#position);
      if (dot === -1) {
        if (this.#buffer.length - this.#position > 8) throw new Error("Bad instruction: no length");
        return done;
      }
      const digits = this.#buffer.slice(this.#position, dot);
      const length = Number(digits);
      if (!/^\d{1,8}$/.test(digits) || length > MAX_ELEMENT) throw new Error("Bad instruction: length");

      const end = this.#endOf(dot + 1, length);
      if (end === -1 || end >= this.#buffer.length) return done;
      const terminator = this.#buffer[end];
      if (terminator !== "," && terminator !== ";") throw new Error("Bad instruction: terminator");

      this.#elements.push(this.#buffer.slice(dot + 1, end));
      this.#position = end + 1;
      if (terminator === ";") {
        const [opcode = "", ...args] = this.#elements;
        done.push({ raw: this.#buffer.slice(0, this.#position), opcode, args });
        this.#buffer = this.#buffer.slice(this.#position);
        this.#position = 0;
        this.#elements = [];
      }
    }
  }

  /** Index after `length` code points from `start`, or -1 when they are not all here yet. */
  #endOf(start: number, length: number): number {
    if (start + length > this.#buffer.length) return -1;
    if (!/[\ud800-\udbff]/.test(this.#buffer.slice(start, start + length))) return start + length;
    let i = start;
    for (let n = 0; n < length; n++) {
      if (i >= this.#buffer.length) return -1;
      i += (this.#buffer.codePointAt(i) ?? 0) > 0xffff ? 2 : 1;
    }
    return i;
  }
}
