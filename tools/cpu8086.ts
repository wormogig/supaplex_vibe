// A small 8086 interpreter for checking against the original code. Executes the text produced by objdump (binutils).
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

type Op = () => number | void;
interface Instruction { op: Op; next: number }
interface Operand { width: number; get(): number; set(v: number): void }

export interface CpuOptions {
  memory: Uint8Array;
  /** Linear address of the code segment. */
  cs: number;
  ds: number;
  es: number;
  codeSize: number;
  /** Procedures whose calls are skipped. */
  stubs?: ReadonlySet<number>;
  onOut?(port: number, value: number): void;
  /** false forbids writing the byte. */
  canWrite?(address: number): boolean;
}

export class Cpu {
  readonly r: Record<string, number> = { ax: 0, bx: 0, cx: 0, dx: 0, si: 0, di: 0, bp: 0, sp: 0xfff0 };
  readonly mem: Uint8Array;
  private readonly o: CpuOptions;
  private readonly seg: Record<string, number>;
  private readonly dir = mkdtempSync(join(tmpdir(), 'cpu-'));
  private readonly text = new Map<number, [text: string, next: number]>();
  private readonly cache = new Map<number, Instruction>();
  private readonly stack: number[] = [];
  private CF = 0;
  private ZF = 0;
  private SF = 0;
  private OF = 0;

  constructor(o: CpuOptions) {
    this.o = o;
    this.mem = o.memory;
    this.seg = { cs: o.cs, ds: o.ds, es: o.es, ss: o.ds };
    writeFileSync(join(this.dir, 'code.bin'), o.memory.subarray(o.cs, o.cs + o.codeSize));
    process.once('exit', () => rmSync(this.dir, { recursive: true, force: true }));
  }

  resetSegments(): void { this.seg.ds = this.o.ds; this.seg.es = this.o.es; }

  /** Runs a procedure until it returns. */
  call(address: number): void {
    this.stack.length = 0;
    this.stack.push(-1);
    for (let ip = address; ip !== -1;) {
      let i = this.cache.get(ip);
      if (!i) this.cache.set(ip, (i = this.compile(ip)));
      ip = i.op() ?? i.next;
    }
  }

  read(a: number, width: number): number { return width === 1 ? this.mem[a]! : this.mem[a]! | (this.mem[a + 1]! << 8); }
  write(a: number, v: number, width: number): void {
    if (this.o.canWrite && !this.o.canWrite(a)) return;
    this.mem[a] = v;
    if (width === 2) this.mem[a + 1] = v >> 8;
  }

  /** Disassembles from the entry point: a linear pass gets lost in the data between procedures. */
  private disassemble(from: number): void {
    const listing = execFileSync('objdump', ['-D', '-b', 'binary', '-m', 'i8086', '-M', 'intel', `--start-address=${from}`,
      `--stop-address=${Math.min(this.o.codeSize, from + 0x800)}`, join(this.dir, 'code.bin')], { encoding: 'utf8', maxBuffer: 1 << 26 });
    const rows = [...listing.matchAll(/^\s*([0-9a-f]+):\t[^\t]*\t(.*)$/gm)].map(m => [parseInt(m[1]!, 16), m[2]!.trim()] as const);
    rows.forEach(([a, t], i) => { if (i + 1 < rows.length && !this.text.has(a)) this.text.set(a, [t, rows[i + 1]![0]]); });
  }

  private operand(source: string, hint: number): Operand {
    const { r, seg } = this;
    const s = source.trim();
    if (/^[abcd]x$|^[sd]i$|^[bs]p$/.test(s)) return { width: 2, get: () => r[s]!, set: v => { r[s] = v & 0xffff; } };
    if (/^[abcd][hl]$/.test(s)) {
      const x = s[0] + 'x';
      return s[1] === 'l'
        ? { width: 1, get: () => r[x]! & 255, set: v => { r[x] = (r[x]! & 0xff00) | (v & 255); } }
        : { width: 1, get: () => r[x]! >> 8, set: v => { r[x] = (r[x]! & 255) | ((v & 255) << 8); } };
    }
    if (/^[cdes]s$/.test(s)) return { width: 2, get: () => seg[s]! >> 4, set: v => { seg[s] = (v & 0xffff) << 4; } };
    if (/^-?0x[0-9a-f]+$|^\d+$/.test(s)) {
      const v = Number(s) & 0xffff;
      return { width: 0, get: () => v, set() { throw new Error('write to a constant'); } };
    }
    const m = s.match(/^(?:(BYTE|WORD) PTR )?(?:([cde]s):)?(?:\[(.*)\]|(0x[0-9a-f]+))$/);
    if (!m) throw new Error('operand ' + s);
    const width = m[1] ? (m[1] === 'BYTE' ? 1 : 2) : hint;
    const segment = m[2] ?? 'ds';
    const terms = (m[3] ?? m[4]!).replace(/-/g, '+-').split('+').filter(Boolean);
    const regs = terms.filter(t => /^[a-z]/.test(t));
    const disp = terms.filter(t => !/^[a-z]/.test(t)).reduce((n, t) => n + (t[0] === '-' ? -Number(t.slice(1)) : Number(t)), 0);
    const at = () => seg[segment]! + ((regs.reduce((n, x) => n + r[x]!, 0) + disp) & 0xffff);
    return { width, get: () => this.read(at(), width), set: v => this.write(at(), v, width) };
  }

  private flags(v: number, width: number): void {
    const top = width === 1 ? 0x80 : 0x8000;
    this.ZF = (v & (top * 2 - 1)) === 0 ? 1 : 0;
    this.SF = v & top ? 1 : 0;
  }

  private jumpCondition(name: string): (() => boolean) | undefined {
    switch (name) {
      case 'jmp': return () => true;
      case 'je': return () => this.ZF === 1;
      case 'jne': return () => this.ZF === 0;
      case 'js': return () => this.SF === 1;
      case 'jns': return () => this.SF === 0;
      case 'jl': return () => this.SF !== this.OF;
      case 'jge': return () => this.SF === this.OF;
      case 'jg': return () => this.ZF === 0 && this.SF === this.OF;
      case 'jle': return () => this.ZF === 1 || this.SF !== this.OF;
      case 'jb': return () => this.CF === 1;
      case 'jae': return () => this.CF === 0;
      case 'jbe': return () => this.CF === 1 || this.ZF === 1;
      case 'ja': return () => this.CF === 0 && this.ZF === 0;
      default: return undefined;
    }
  }

  private compile(a: number): Instruction {
    if (!this.text.has(a)) this.disassemble(a);
    const row = this.text.get(a);
    if (!row) throw new Error('no code at address ' + a.toString(16));
    const { r, seg, stack } = this;
    const [source, next] = row;
    const m = source.match(/^(rep )?(\w+)\s*(.*)$/)!;
    const name = m[2]!;
    const parts = m[3] ? m[3].split(',') : [];
    const make = (op: Op): Instruction => ({ op, next });
    const one = (hint = 0) => this.operand(parts[0]!, hint);
    const two = () => {
      let x = this.operand(parts[0]!, 0), y = this.operand(parts[1]!, 0);
      const width = x.width || y.width;
      if (!x.width) x = this.operand(parts[0]!, width);
      if (!y.width) y = this.operand(parts[1]!, width);
      return [x, y, width] as const;
    };
    const arithmetic = (subtract: boolean, store: boolean) => {
      const [x, y, width] = two();
      const mask = width === 1 ? 0xff : 0xffff, top = (mask + 1) / 2;
      return make(() => {
        const p = x.get(), q = y.get() & mask, v = subtract ? p - q : p + q;
        this.CF = v < 0 || v > mask ? 1 : 0;
        this.OF = (subtract ? (p ^ q) & (p ^ v) : ~(p ^ q) & (p ^ v)) & top ? 1 : 0;
        this.flags(v, width);
        if (store) x.set(v & mask);
      });
    };
    const logic = (f: (p: number, q: number) => number, store: boolean) => {
      const [x, y, width] = two();
      return make(() => {
        const v = f(x.get(), y.get());
        this.CF = this.OF = 0;
        this.flags(v, width);
        if (store) x.set(v);
      });
    };
    const target = () => {
      if (/^0x/.test(parts[0]!)) { const to = Number(parts[0]); return () => to; }
      return one(2).get;
    };

    const jumps = this.jumpCondition(name);
    if (jumps) { const to = target(); return make(() => (jumps() ? to() : undefined)); }
    switch (name) {
      case 'mov': { const [x, y] = two(); return make(() => x.set(y.get())); }
      case 'cmp': return arithmetic(true, false);
      case 'sub': return arithmetic(true, true);
      case 'add': return arithmetic(false, true);
      case 'and': return logic((p, q) => p & q, true);
      case 'or': return logic((p, q) => p | q, true);
      case 'xor': return logic((p, q) => p ^ q, true);
      case 'test': return logic((p, q) => p & q, false);
      case 'inc': case 'dec': {
        const x = one(), k = name === 'inc' ? 1 : -1;
        const mask = x.width === 1 ? 0xff : 0xffff, edge = k === 1 ? (mask + 1) / 2 : (mask - 1) / 2;
        return make(() => { const v = (x.get() + k) & mask; x.set(v); this.flags(v, x.width); this.OF = v === edge ? 1 : 0; });
      }
      case 'neg': { const x = one(); return make(() => { const v = -x.get(); this.CF = v ? 1 : 0; x.set(v); this.flags(v, x.width); }); }
      case 'shl': case 'shr': {
        const x = one(), n = this.operand(parts[1]!, 1);
        const size = x.width * 8;
        return make(() => {
          const p = x.get(), k = n.get();
          if (!k) return;
          const v = name === 'shl' ? p << k : p >> k;
          this.CF = (name === 'shl' ? p >> (size - k) : p >> (k - 1)) & 1;
          x.set(v);
          this.flags(v, x.width);
        });
      }
      case 'xchg': { const [x, y] = two(); return make(() => { const v = x.get(); x.set(y.get()); y.set(v); }); }
      case 'mul': { const x = one(); return make(() => { const v = r.ax! * x.get(); r.ax = v & 0xffff; r.dx = Math.floor(v / 65536); }); }
      case 'imul': {
        const x = one();
        if (x.width !== 1) break;
        return make(() => { r.ax = Math.imul((r.ax! << 24) >> 24, (x.get() << 24) >> 24) & 0xffff; });
      }
      case 'div': {
        const x = one();
        if (x.width !== 1) break;
        return make(() => { const n = r.ax!, q = x.get(); r.ax = (Math.floor(n / q) & 255) | ((n % q) << 8); });
      }
      case 'push': { const x = one(2); return make(() => { stack.push(x.get()); }); }
      case 'pop': { const x = one(2); return make(() => x.set(stack.pop()!)); }
      case 'call': {
        const to = target();
        return make(() => {
          const f = to();
          if (this.o.stubs?.has(f)) return;
          stack.push(next);
          return f;
        });
      }
      case 'ret': case 'iret': return make(() => stack.pop()!);
      case 'loop': { const to = target(); return make(() => { r.cx = (r.cx! - 1) & 0xffff; return r.cx ? to() : undefined; }); }
      case 'lods': {
        const width = parts[0] === 'al' ? 1 : 2, x = one();
        return make(() => { x.set(this.read(seg.ds! + r.si!, width)); r.si = (r.si! + width) & 0xffff; });
      }
      case 'movs': {
        const width = m[3]!.startsWith('BYTE') ? 1 : 2, repeat = !!m[1];
        return make(() => {
          for (let n = repeat ? r.cx! : 1; n > 0; n--) {
            this.write(seg.es! + r.di!, this.read(seg.ds! + r.si!, width), width);
            r.si = (r.si! + width) & 0xffff;
            r.di = (r.di! + width) & 0xffff;
          }
          if (repeat) r.cx = 0;
        });
      }
      case 'repnz': return make(() => {
        while (r.cx) {
          r.cx--;
          const v = this.read(seg.es! + r.di!, 2);
          r.di = (r.di! + 2) & 0xffff;
          if (v === r.ax) break;
        }
      });
      case 'stc': return make(() => { this.CF = 1; });
      case 'clc': return make(() => { this.CF = 0; });
      case 'out': return make(() => this.o.onOut?.(r.dx!, r.ax! & 255));
      case 'in': case 'cld': case 'nop': case 'sti': case 'cli': return make(() => {});
    }
    throw new Error(`instruction ${source} at address ${a.toString(16)}`);
  }
}
