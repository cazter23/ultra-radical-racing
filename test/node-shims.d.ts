// The few Node built-ins the tests use. The project has no @types/node (no new dependencies), so
// these minimal declarations type them. Tests run under Node, where the real modules exist.
declare module 'node:fs' {
  interface NodeBuffer extends Uint8Array {
    subarray(start?: number, end?: number): NodeBuffer;
    toString(encoding?: string): string;
  }
  interface Dirent {
    readonly name: string;
    readonly parentPath: string;
    isFile(): boolean;
  }
  const fs: {
    existsSync(path: string): boolean;
    readFileSync(path: string): NodeBuffer;
    readFileSync(path: string, encoding: 'utf8'): string;
    readdirSync(path: string, options: { recursive: true; withFileTypes: true }): Dirent[];
    statSync(path: string): { size: number };
  };
  export default fs;
}
declare module 'node:path' {
  const path: {
    dirname(path: string): string;
    join(...parts: string[]): string;
    relative(from: string, to: string): string;
    resolve(...parts: string[]): string;
  };
  export default path;
}
declare module 'node:url' {
  export function fileURLToPath(url: URL): string;
}
