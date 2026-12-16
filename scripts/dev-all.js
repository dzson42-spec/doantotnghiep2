import { spawn } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const serverDir = path.join(rootDir, 'server');
const viteBin = path.join(rootDir, 'node_modules', 'vite', 'bin', 'vite.js');

const children = [];
let shuttingDown = false;

const shutdown = (code = 0) => {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    if (!child.killed) {
      try {
        child.kill('SIGTERM');
      } catch {
        // ignore
      }
    }
  }
  process.exit(code);
};

const startNodeProcess = (name, args, cwd) => {
  const child = spawn(process.execPath, args, {
    cwd,
    stdio: 'inherit',
  });
  children.push(child);
  child.on('exit', (code) => {
    if (!shuttingDown && code !== 0) {
      console.error(`[CineVite] ${name} exited with code ${code}`);
      shutdown(code ?? 1);
    }
  });
  return child;
};

startNodeProcess('Backend', ['--watch', 'src/server.js'], serverDir);
startNodeProcess('Frontend', [viteBin], rootDir);

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
