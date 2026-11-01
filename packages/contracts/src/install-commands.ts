/**
 * How people install shipLua on Windows: download the script to a file, then run that file.
 * Never pipe the download into Invoke-Expression: Windows Security flags download-and-run-in-memory as a threat even when
 * the script is clean, and blocks it with "Access is denied". Two steps avoid that pattern; the
 * first one prints nothing, which the UI says so nobody thinks it failed.
 */
export interface WindowsInstall {
  /** Step 1: saves the installer to the temp folder (prints nothing). */
  download: string;
  /** Step 2: runs the saved installer for this one run, without changing any setting. */
  run: string;
  /** Both steps, one per line, for a single copy button. */
  both: string;
}

export function windowsInstall(
  scriptUrl: string,
  fileName = 'shiplua-install.ps1',
): WindowsInstall {
  const path = `$env:TEMP\\${fileName}`;
  const download = `irm ${scriptUrl} -OutFile ${path}`;
  const run = `powershell -ExecutionPolicy Bypass -File ${path}`;
  return { download, run, both: `${download}\n${run}` };
}

/** The shipLua CLI installers (Node 20 or newer runs the CLI). */
export function cliInstallCommands(origin: string) {
  return {
    windows: windowsInstall(`${origin}/cli/install.ps1`),
    mac: `curl -fsSL ${origin}/cli/install.sh | sh`,
  };
}

/** The Studio plugin installers. */
export function pluginInstallCommands(origin: string) {
  return {
    windows: windowsInstall(`${origin}/studio/install.ps1`, 'shiplua-studio-install.ps1'),
    mac: `curl -fsSL ${origin}/studio/install.sh | sh`,
  };
}

/** Said next to every Windows command so a silent first step doesn't look broken. */
export const WINDOWS_INSTALL_NOTE =
  'Windows install is two steps: the first command downloads the installer and prints nothing, the second runs it.';
