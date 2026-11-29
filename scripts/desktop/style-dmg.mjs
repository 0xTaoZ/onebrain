import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  renameSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const defaultDmgDir = join(
  root,
  'src-tauri',
  'target',
  'release',
  'bundle',
  'dmg'
);

function usage() {
  return [
    'Usage:',
    '  node scripts/desktop/style-dmg.mjs --all',
    '  node scripts/desktop/style-dmg.mjs --dmg <template.dmg> [--app <signed.app>] [--output <styled.dmg>]',
  ].join('\n');
}

export function parseArgs(argv) {
  const options = { all: false, dmg: null, app: null, output: null };

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--all') {
      options.all = true;
      continue;
    }
    if (['--dmg', '--app', '--output'].includes(argument)) {
      const value = argv[index + 1];
      if (!value || value.startsWith('--')) {
        throw new Error(`Missing value for ${argument}\n${usage()}`);
      }
      options[argument.slice(2)] = resolve(value);
      index += 1;
      continue;
    }
    throw new Error(`Unknown argument: ${argument}\n${usage()}`);
  }

  if (options.all === Boolean(options.dmg)) {
    throw new Error(`Choose exactly one of --all or --dmg\n${usage()}`);
  }
  if (options.all && (options.app || options.output)) {
    throw new Error(`--app and --output require --dmg\n${usage()}`);
  }
  if (options.output && !options.app) {
    throw new Error(`--output requires --app\n${usage()}`);
  }

  return options;
}

export function findDmgFiles(directory = defaultDmgDir) {
  if (!existsSync(directory)) return [];

  return readdirSync(directory)
    .filter(
      (fileName) =>
        fileName.endsWith('.dmg') && fileName !== 'openteams-signed.dmg'
    )
    .sort()
    .map((fileName) => join(directory, fileName));
}

function run(command, args) {
  execFileSync(command, args, { stdio: 'inherit' });
}

// The first-launch guide for unsigned builds, shown next to the app.
export const installGuideSource = join(
  root,
  'docs',
  'install',
  'OneBrain-Read-Me-First.pdf'
);
export const installGuideName = 'Read Me First 请先读我.pdf';
// Finder layout of the DMG window. It must match src-tauri/tauri.conf.json
// (bundle.dmg) and src-tauri/dmg/background.png, which is 660x600.
export const dmgLayout = {
  windowSize: { width: 660, height: 600 },
  iconSize: 128,
  appPosition: { x: 180, y: 212 },
  applicationFolderPosition: { x: 480, y: 212 },
};
// Below the app and Applications icons, under the hint in the background.
export const installGuidePosition = { x: 330, y: 440 };
/**
 * Arguments for the create-dmg script Tauri leaves next to its DMG
 * (bundle_dmg.sh). Building the image in one pass writes the background,
 * window size and every icon position together, so nothing depends on
 * Finder saving a layout changed after the fact.
 */
export function createDmgArgs({ volumeName, volumeIcon, appName, output, sourceFolder }) {
  const { windowSize, iconSize, appPosition, applicationFolderPosition } = dmgLayout;
  const args = ['--volname', volumeName];
  if (volumeIcon) args.push('--volicon', volumeIcon);
  args.push(
    '--background', dmgBackground,
    '--window-size', String(windowSize.width), String(windowSize.height),
    '--icon-size', String(iconSize),
    '--icon', appName, String(appPosition.x), String(appPosition.y),
    '--hide-extension', appName,
    '--app-drop-link', String(applicationFolderPosition.x), String(applicationFolderPosition.y),
    '--add-file', installGuideName, installGuideSource,
    String(installGuidePosition.x), String(installGuidePosition.y),
    '--no-internet-enable',
    output,
    sourceFolder
  );
  return args;
}

export const dmgBackground = join(root, 'src-tauri', 'dmg', 'background.png');

function volumeNameOf(mountPath) {
  const info = execFileSync('/usr/sbin/diskutil', ['info', mountPath], { encoding: 'utf8' });
  const match = info.match(/^\s*Volume Name:\s*(.+)$/m);
  if (!match) throw new Error(`Could not read the volume name of ${mountPath}`);
  return match[1].trim();
}

function findBundleDmgScript(dmg) {
  for (const directory of [dirname(dmg), defaultDmgDir]) {
    const script = join(directory, 'bundle_dmg.sh');
    if (existsSync(script)) return script;
  }
  throw new Error('bundle_dmg.sh not found next to the DMG. Build with `pnpm tauri build --bundles app,dmg` first.');
}

function findMountedApp(mountPath) {
  const appNames = readdirSync(mountPath).filter((name) => name.endsWith('.app'));
  if (appNames.length !== 1) {
    throw new Error(
      `Expected one .app in ${mountPath}, found ${appNames.length}`
    );
  }
  return join(mountPath, appNames[0]);
}

/**
 * create-dmg leaves the volume icon and background folder visible to anyone
 * who shows hidden files. Set the invisible flag on them; this only touches
 * file attributes, so the Finder layout in .DS_Store stays as written.
 */
function hideVolumeFiles(dmgPath, workDir) {
  const writable = join(workDir, 'hide.dmg');
  const mount = join(workDir, 'hide-mount');
  mkdirSync(mount);
  run('/usr/bin/hdiutil', ['convert', dmgPath, '-format', 'UDRW', '-o', writable]);
  run('/usr/bin/hdiutil', [
    'attach', '-readwrite', '-nobrowse', '-noverify', '-noautoopen',
    '-mountpoint', mount, writable,
  ]);
  try {
    for (const name of ['.VolumeIcon.icns', '.background']) {
      const path = join(mount, name);
      if (existsSync(path)) run('/usr/bin/SetFile', ['-a', 'V', path]);
    }
    rmSync(join(mount, '.fseventsd'), { recursive: true, force: true });
  } finally {
    run('/usr/bin/hdiutil', ['detach', mount]);
  }
  rmSync(dmgPath);
  run('/usr/bin/hdiutil', [
    'convert', writable, '-format', 'UDZO', '-imagekey', 'zlib-level=9', '-o', dmgPath,
  ]);
}

export function styleDmg({ dmg, app = null, output = null }) {
  if (!existsSync(dmg)) throw new Error(`DMG not found: ${dmg}`);
  if (app && !existsSync(app)) throw new Error(`App bundle not found: ${app}`);
  if (!existsSync(installGuideSource)) {
    throw new Error(
      `Install guide not found: ${installGuideSource}. Run scripts/desktop/build-install-guide.sh`
    );
  }
  const bundleDmgScript = findBundleDmgScript(dmg);

  const outputPath = output ?? dmg;
  const workDir = mkdtempSync(join(tmpdir(), 'onebrain-dmg-'));
  const mountPath = join(workDir, 'template');
  const sourceFolder = join(workDir, 'source');
  const savedVolumeIcon = join(workDir, 'VolumeIcon.icns');
  const styledDmg = join(workDir, 'styled.dmg');
  const adjacentOutput = `${outputPath}.styled-${process.pid}`;
  let mounted = false;

  mkdirSync(mountPath);
  mkdirSync(sourceFolder);

  try {
    run('/usr/bin/hdiutil', [
      'attach', '-readonly', '-nobrowse', '-noverify', '-noautoopen',
      '-mountpoint', mountPath, dmg,
    ]);
    mounted = true;

    const volumeName = volumeNameOf(mountPath);
    const templateApp = findMountedApp(mountPath);
    const appName = basename(templateApp);
    run('/usr/bin/ditto', [app ?? templateApp, join(sourceFolder, appName)]);
    const templateIcon = join(mountPath, '.VolumeIcon.icns');
    if (existsSync(templateIcon)) copyFileSync(templateIcon, savedVolumeIcon);

    run('/usr/bin/hdiutil', ['detach', mountPath]);
    mounted = false;

    // create-dmg mounts the new image at /Volumes/<name>; an image with the
    // same name already mounted there would receive the layout instead.
    if (existsSync(join('/Volumes', volumeName))) {
      throw new Error(`Eject /Volumes/${volumeName} first, then run this again.`);
    }

    run(bundleDmgScript, createDmgArgs({
      volumeName,
      volumeIcon: existsSync(savedVolumeIcon) ? savedVolumeIcon : null,
      appName,
      output: styledDmg,
      sourceFolder,
    }));

    hideVolumeFiles(styledDmg, workDir);

    mkdirSync(dirname(outputPath), { recursive: true });
    copyFileSync(styledDmg, adjacentOutput);
    renameSync(adjacentOutput, outputPath);
    console.log(`Styled DMG written to ${outputPath}`);
  } finally {
    if (mounted) {
      try {
        run('/usr/bin/hdiutil', ['detach', mountPath, '-force']);
      } catch {
        console.error(`Failed to detach temporary DMG mount: ${mountPath}`);
      }
    }
    rmSync(adjacentOutput, { force: true });
    rmSync(workDir, { recursive: true, force: true });
  }
}

export function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);

  if (process.platform !== 'darwin') {
    console.log('Skipping DMG styling because this is not macOS.');
    return;
  }

  if (options.all) {
    const dmgFiles = findDmgFiles();
    if (dmgFiles.length === 0) {
      throw new Error(`No DMG files found under ${defaultDmgDir}`);
    }
    for (const dmg of dmgFiles) styleDmg({ dmg });
    return;
  }

  styleDmg(options);
}

const isEntrypoint = process.argv[1]
  ? resolve(process.argv[1]) === fileURLToPath(import.meta.url)
  : false;

if (isEntrypoint) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
