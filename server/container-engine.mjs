export function containerLauncher(engine) {
  if (engine === 'wsl-podman') return ['wsl.exe', ['-d', 'Ubuntu-24.04', '--user', 'root', '--', '/usr/bin/podman']];
  return ['podman', 'docker'].includes(engine) ? [engine, []] : null;
}
