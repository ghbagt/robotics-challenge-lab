import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const project = fileURLToPath(new URL('../', import.meta.url));
const sourceDirectory = join(project, 'server', 'python-wasm');
const profile = process.env.GRADER_WASM_PROFILE || 'python-wasm';
const runtime = /^python-wasm(?:-candidate-[a-z0-9-]+)?$/i.test(profile) ? join(project, '.runtime', profile) : null;
const worker = join(sourceDirectory, 'worker.py');
const hostLimits = join(sourceDirectory, 'windows_job.py');
const maxOutput = 8192;
const wallTimeMs = 6000;
const greeting = Buffer.from('grader-ready\n');
const hash = path => createHash('sha256').update(readFileSync(path)).digest('hex');
let verified;

function fileStamp(path) {
  const details = statSync(path, { bigint: true });
  if (!details.isFile()) throw new Error('Expected a local runtime file');
  return [details.dev, details.ino, details.size, details.mtimeNs, details.ctimeNs].join(':');
}

export function wasmRuntime() {
  if (!runtime || process.platform !== 'win32' || process.arch !== 'x64') return null;
  try {
    const metadata = join(runtime, 'manifest.json');
    const component = join(runtime, 'grader.wasm');
    const native = join(runtime, 'grader.cwasm');
    const packagePath = join(runtime, 'packages', 'wasmtime');
    const engineFiles = [join(packagePath, '__init__.py'), join(packagePath, 'win32-x86_64', '_wasmtime.dll')];
    const inputs = ['world.wit', 'guest.py', 'requirements-windows.lock'];
    const signature = [metadata, component, native, worker, hostLimits, ...engineFiles, ...inputs.map(file => join(sourceDirectory, file))]
      .map(fileStamp).join('|');
    if (verified?.signature === signature && fileStamp(verified.configuration.python) === verified.pythonStamp) return verified.configuration;
    const manifest = JSON.parse(readFileSync(metadata, 'utf8'));
    if (manifest.schemaVersion !== 1 || typeof manifest.python !== 'string' || !isAbsolute(manifest.python) ||
      manifest.wasmtimeVersion !== '51.0.0' || manifest.componentizeVersion !== '0.25.1' || !Array.isArray(manifest.imports) || manifest.imports.length ||
      statSync(component).size > 64 * 1024 * 1024 || statSync(native).size > 96 * 1024 * 1024 ||
      hash(component) !== manifest.artifactSha256 || hash(native) !== manifest.nativeSha256 ||
      inputs.some(name => hash(join(sourceDirectory, name)) !== manifest.sources?.[name])) return null;
    const execution = {
      backend: 'wasm', engineVersion: manifest.wasmtimeVersion, pythonVersion: manifest.guestPythonVersion,
      artifactSha256: manifest.artifactSha256, nativeSha256: manifest.nativeSha256,
      workerSha256: hash(worker), jobSha256: hash(hostLimits)
    };
    const configuration = { python: manifest.python, runtime, execution };
    verified = { signature, configuration, pythonStamp: fileStamp(manifest.python) };
    return configuration;
  } catch { return null; }
}

export function parseWasmResponse(output) {
  try {
    const record = JSON.parse(output);
    if (record?.status === 'ok' && Array.isArray(record.values)) return { code: 0, output: JSON.stringify(record.values) };
    if (record?.status === 'timeout') return { timedOut: true };
    if (record?.status === 'overflow') return { overflow: true };
    if (record?.status === 'invalid') return { code: 1 };
  } catch { /* A stopped worker may not have delivered a full response. */ }
  return { unavailable: true };
}

export function runPythonWasm(configuration, request, { practice = false } = {}) {
  return new Promise(resolve => {
    const env = process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {};
    let reply = [];
    let read = 0;
    let prefix = Buffer.alloc(0);
    let ready = false;
    let interrupted;
    let failed = false;
    const child = spawn(configuration.python, ['-I', '-B', '-S', worker, configuration.runtime, ...(practice ? ['--practice'] : [])], {
      cwd: configuration.runtime, windowsHide: true, env, stdio: ['pipe', 'pipe', 'ignore']
    });
    function stop(outcome) {
      if (interrupted) return;
      interrupted = outcome;
      reply = [];
      child.kill();
    }
    const deadline = setTimeout(() => stop(ready ? { timedOut: true } : { unavailable: true }), wallTimeMs);
    child.on('error', () => { failed = true; });
    child.stdout.on('data', chunk => {
      if (interrupted) return;
      if (prefix.length < greeting.length) {
        prefix = Buffer.concat([prefix, chunk.subarray(0, greeting.length - prefix.length)]);
        ready = prefix.equals(greeting);
      }
      read += chunk.length;
      if (read > maxOutput + greeting.length + 2) stop(ready ? { overflow: true } : { unavailable: true });
      else reply.push(chunk);
    });
    child.on('close', code => {
      clearTimeout(deadline);
      const value = ready ? Buffer.concat(reply).subarray(greeting.length).toString('utf8') : '';
      resolve(interrupted || (failed || code !== 0 ? { unavailable: true } : parseWasmResponse(value)));
    });
    child.stdin.on('error', () => {});
    child.stdin.end(JSON.stringify(request));
  });
}
