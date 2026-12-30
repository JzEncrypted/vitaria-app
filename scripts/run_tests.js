import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';

const env = {
  ...process.env,
  JWT_SECRET: process.env.JWT_SECRET || 'isolated-test-jwt-secret-at-least-32-chars',
  SQLITE_PATH: path.join(os.tmpdir(), `vitaria-tests-${process.pid}.sqlite`),
};
const child = spawn(process.execPath, ['--test'], { stdio: 'inherit', env });
child.once('error', (error) => { console.error(error); process.exitCode = 1; });
child.once('exit', (code, signal) => { process.exitCode = code ?? (signal ? 1 : 0); });
