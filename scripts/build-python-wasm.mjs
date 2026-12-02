import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFile, lstat, mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, writeFile } from "node:fs/promises";
import { basename, dirname, isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs, promisify } from "node:util";

const exec = promisify(execFile);
const stagePrefix = "python-wasm-stage-";
const pythonFlags = ["-I", "-S", "-B", "-X", "utf8"];
const sourceFiles = ["world.wit", "guest.py", "requirements-windows.lock"];
const versions = {
  componentizeVersion: "0.25.1",
  wasmtimeVersion: "51.0.0",
  guestPythonVersion: "3.14.0",
};
const wheelNames = [
  "componentize_py-" + versions.componentizeVersion + "-cp39-abi3-win_amd64.whl",
  "wasmtime-" + versions.wasmtimeVersion + "-py3-none-win_amd64.whl",
];

const pythonInfo = [
  "import json, sys, sysconfig",
  "print(json.dumps({'python': sys._base_executable, 'pythonVersion': sys.version.split()[0],",
  "                  'platform': sysconfig.get_platform(), 'implementation': sys.implementation.name,",
  "                  'supported': sys.version_info >= (3, 10)}))",
].join("\n");
const pipMain = [
  "import runpy, sys, sysconfig",
  "sys.path.append(sysconfig.get_path('purelib'))",
  "runpy.run_module('pip', run_name='__main__')",
].join("\n");
const componentizeMain = [
  "import sys",
  "sys.path.insert(0, sys.argv.pop(1))",
  "from componentize_py import script",
  "script()",
].join("\n");
const compileAndVerifyComponent = [
  "import sys",
  "from importlib.metadata import version",
  "sys.path.insert(0, sys.argv[1])",
  "from wasmtime import Config, Engine, Store",
  "from wasmtime.component import Component, Linker",
  "assert version('componentize-py') == sys.argv[4]",
  "assert version('wasmtime') == sys.argv[5]",
  "config = Config()",
  "config.consume_fuel = True",
  "config.parallel_compilation = False",
  "engine = Engine(config)",
  "component = Component.from_file(engine, sys.argv[2])",
  "with open(sys.argv[3], 'xb') as native:",
  "    native.write(component.serialize())",
  // Only the just-produced native bytes may enter the deserializer.
  "component = Component.deserialize_file(engine, sys.argv[3])",
  "imports = component.type.imports(engine)",
  "if imports:",
  "    raise RuntimeError(f'Grader declares forbidden host imports: {list(imports)}')",
  "store = Store(engine)",
  "store.set_fuel(50_000_000)",
  "instance = Linker(engine).instantiate(store, component)",
  "if instance.get_func(store, 'evaluate') is None:",
  "    raise RuntimeError('Grader does not export evaluate')",
].join("\n");

async function sha256(path) {
  return createHash("sha256").update(await readFile(path)).digest("hex");
}

async function exists(path) {
  try {
    await lstat(path);
    return true;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return false;
  }
}

function subprocessEnv(temp) {
  const env = {
    TEMP: temp,
    TMP: temp,
    TMPDIR: temp,
    APPDATA: temp,
    LOCALAPPDATA: temp,
    XDG_CACHE_HOME: temp,
    PIP_CONFIG_FILE: "NUL",
  };
  for (const key of ["SystemRoot", "SystemDrive", "WINDIR", "NUMBER_OF_PROCESSORS"]) {
    if (process.env[key]) env[key] = process.env[key];
  }
  return env;
}

async function run(program, args, options, stage) {
  try {
    const { stdout } = await exec(program, args, {
      ...options,
      windowsHide: true,
      timeout: 240_000,
      maxBuffer: 1024 * 1024,
    });
    return stdout;
  } catch (error) {
    const detail = String(error.stderr || error.code || error.message).trim();
    throw new Error(stage + "失败。" + (detail ? "\n" + detail : ""));
  }
}

async function findPython(path, options) {
  if (path && !isAbsolute(path)) throw new Error("--python 需要原生 Python 可执行文件的绝对路径。");
  const launcher = path || join(process.env.SystemRoot || "C:\\Windows", "py.exe");
  const launcherArgs = path ? [] : ["-3"];
  let info;
  try {
    const detected = JSON.parse(await run(launcher, [...launcherArgs, ...pythonFlags, "-c", pythonInfo], options, "检查 Python"));
    if (!isAbsolute(detected.python)) throw new Error("未得到原生 Python 的绝对路径。");
    const python = await realpath(detected.python);
    info = JSON.parse(await run(python, [...pythonFlags, "-c", pythonInfo], options, "检查原生 Python"));
    info.python = python;
  } catch (error) {
    throw new Error(error.message + "\n请用 --python 指定已安装的 Windows x64 CPython 3.10+ 可执行文件。");
  }
  if (!info.supported || info.implementation !== "cpython" || info.platform !== "win-amd64") {
    throw new Error("构建需要 Windows x64 CPython 3.10 或更新版本。");
  }
  return { python: info.python, pythonVersion: info.pythonVersion };
}

async function publish(candidate, runtime, suffix) {
  const target = join(runtime, "python-wasm");
  try {
    if (!await exists(target)) {
      await rename(candidate, target);
      return target;
    }
  } catch (error) {
    if (!["EEXIST", "ENOTEMPTY", "EPERM", "EACCES"].includes(error.code) || !await exists(target)) {
      throw error;
    }
  }
  const pending = join(runtime, "python-wasm-candidate-" + suffix);
  await rename(candidate, pending);
  console.log("现有构建保留在 " + target);
  return pending;
}

async function build({ python: requestedPython, world }) {
  const project = await realpath(fileURLToPath(new URL("../", import.meta.url)));
  const sourceDir = join(project, "server", "python-wasm");
  const runtimePath = join(project, ".runtime");
  await mkdir(runtimePath, { recursive: true });
  const runtime = await realpath(runtimePath);
  if (runtime.toLowerCase() !== runtimePath.toLowerCase()) {
    throw new Error(".runtime 必须指向项目内的实际目录。");
  }

  const stage = await mkdtemp(join(runtime, stagePrefix));
  try {
    const temp = join(stage, "temp");
    const candidate = join(stage, "candidate");
    const guestSource = join(stage, "guest-source");
    const wheelDir = join(stage, "wheels");
    const packages = join(candidate, "packages");
    // componentize-py otherwise discovers host site-packages automatically.
    const buildEnvironment = join(stage, "build-environment");
    await Promise.all([
      mkdir(temp),
      mkdir(guestSource),
      mkdir(wheelDir),
      mkdir(packages, { recursive: true }),
      mkdir(join(buildEnvironment, "Lib", "site-packages"), { recursive: true }),
    ]);
    const sources = Object.fromEntries(await Promise.all(sourceFiles.map(async (name) => {
      const staged = join(guestSource, name);
      await copyFile(join(sourceDir, name), staged);
      return [name, await sha256(staged)];
    })));
    const env = subprocessEnv(temp);
    const options = { cwd: stage, env };
    const { python, pythonVersion } = await findPython(requestedPython, options);
    const pip = [...pythonFlags, "-c", pipMain, "--isolated", "--disable-pip-version-check", "--no-input", "--no-cache-dir"];
    const requirements = join(guestSource, "requirements-windows.lock");
    const pinned = ["--require-hashes", "--only-binary=:all:", "--no-deps", "-r", requirements];
    const downloadEnv = { ...env };
    for (const key of ["HTTPS_PROXY", "NO_PROXY"]) {
      if (process.env[key]) downloadEnv[key] = process.env[key];
    }
    console.log("从 PyPI 获取两个锁定哈希的 Windows x64 wheel。");
    await run(python, [
      ...pip, "download", "--index-url", "https://pypi.org/simple", "--dest", wheelDir, ...pinned,
    ], { ...options, env: downloadEnv }, "下载构建依赖");
    const downloaded = (await readdir(wheelDir)).sort();
    if (JSON.stringify(downloaded) !== JSON.stringify(wheelNames)) {
      throw new Error("PyPI 返回的 wheel 文件名与锁定的 Windows x64 文件不一致。");
    }
    const wheels = Object.fromEntries(await Promise.all(wheelNames.map(async (name) => {
      return [name, await sha256(join(wheelDir, name))];
    })));
    await run(python, [
      ...pip, "install", "--no-index", "--find-links", wheelDir, "--no-compile", "--target", packages, ...pinned,
    ], options, "安装项目本地构建依赖");

    const artifact = join(candidate, "grader.wasm");
    const native = join(candidate, "grader.cwasm");
    console.log("构建评测器并检查宿主导入。");
    await run(python, [
      ...pythonFlags, "-c", componentizeMain, packages,
      "-d", join(guestSource, "world.wit"), "-w", world,
      "componentize", "--python-path", guestSource, "--stub-wasi", "guest", "-o", artifact,
    ], { ...options, env: { ...env, VIRTUAL_ENV: buildEnvironment } }, "构建 Python WASM");
    await run(python, [
      ...pythonFlags, "-c", compileAndVerifyComponent, packages, artifact, native,
      versions.componentizeVersion, versions.wasmtimeVersion,
    ], options, "预编译并检查 WASM 组件");

    const manifest = {
      schemaVersion: 1,
      python,
      pythonVersion,
      ...versions,
      artifactSha256: await sha256(artifact),
      nativeSha256: await sha256(native),
      sources,
      wheels,
      imports: [],
    };
    await writeFile(join(candidate, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n", { flag: "wx" });
    const destination = await publish(candidate, runtime, basename(stage).slice(stagePrefix.length));
    console.log("构建已就绪 " + destination);
    console.log("grader.wasm SHA-256 " + manifest.artifactSha256);
    console.log("grader.cwasm SHA-256 " + manifest.nativeSha256);
  } finally {
    const resolvedStage = await realpath(stage);
    if (dirname(resolvedStage) === runtime && basename(resolvedStage).startsWith(stagePrefix)) {
      await rm(resolvedStage, { recursive: true, force: true });
    }
  }
}

try {
  const { values } = parseArgs({
    options: {
      python: { type: "string" },
      world: { type: "string", default: "grader" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help) {
    console.log("node scripts/build-python-wasm.mjs [--python <绝对路径>] [--world grader]");
  } else {
    if (process.platform !== "win32") throw new Error("当前依赖锁仅支持 Windows x64。");
    if (!/^[a-z][a-z0-9-]*$/.test(values.world)) throw new Error("无效的 WIT world 名称。");
    await build(values);
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
