// The few Node built-ins the tests use. The project has no @types/node (no new dependencies), so
// these minimal declarations type them. Tests run under Node, where the real modules exist.
declare module 'node:fs' {
  interface NodeBuffer extends Uint8Array {
    subarray(start?: number, end?: number): NodeBuffer;
    toString(encoding?: string): string;
  }
  const fs: {
    existsSync(path: string): boolean;
    readFileSync(path: string): NodeBuffer;
    readFileSync(path: string, encoding: 'utf8'): string;
    statSync(path: string): { size: number };
  };
  export default fs;
}
declare module 'node:path' {
  const path: {
    join(...parts: string[]): string;
    resolve(...parts: string[]): string;
  };
  export default path;
}
