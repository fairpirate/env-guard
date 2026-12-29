import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';

const privateNames = ['.env', '.env.local', '.env.production.local'];
const template = /^\.env\.(example|sample|template)$/;

function git(args, options = {}) {
  const result = spawnSync('git', args, { maxBuffer: 64 * 1024 ** 2, ...options });
  if (result.error) throw result.error;
  // check-ignore returns 1 when none of the supplied names are ignored.
  if (result.status !== 0 && !(args[0] === 'check-ignore' && result.status === 1)) {
    throw new Error(`git ${args[0]} failed (exit ${result.status}). Run from a Git checkout.`);
  }
  return result.stdout;
}

function inspect(root) {
  const tracked = new Map();
  const probes = new Map();
  const entries = new TextDecoder('utf-8', { fatal: true }).decode(
    git(['ls-files', '--stage', '-z', '--full-name', '--', ':/']),
  );
  for (const row of entries.split('\0')) {
    if (!row) continue;
    const tab = row.indexOf('\t');
    const [mode, oid, stage] = row.slice(0, tab).split(' ');
    const path = row.slice(tab + 1);
    if (stage !== '0') throw new Error('Resolve Git conflicts before checking.');
    tracked.set(path, { mode, oid });
    if (template.test(basename(path))) {
      for (const name of privateNames) probes.set(join(dirname(path), name), path);
    }
  }
  if (!probes.size) return { count: 0, findings: [] };

  // Use only repository rules. Never copy env files, templates, symlinks or Git config.
  const sandbox = {
    cwd: root,
    env: { PATH: process.env.PATH, HOME: root, GIT_CONFIG_NOSYSTEM: '1' },
  };
  git(['init', '--quiet', '--template=', '.'], sandbox);
  const rules = new Set();
  for (const path of probes.keys()) {
    let dir = dirname(path);
    while (true) {
      rules.add(join(dir, '.gitignore'));
      if (dir === '.') break;
      dir = dirname(dir);
    }
  }
  for (const path of rules) {
    const entry = tracked.get(path);
    if (!entry?.mode.startsWith('100')) continue;
    const dest = join(root, path);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, git(['cat-file', 'blob', entry.oid]), { flag: 'wx' });
  }

  const fields = git(['check-ignore', '--no-index', '-v', '-n', '-z', '--stdin'], {
    ...sandbox,
    input: [...probes.keys()].join('\0') + '\0',
  })
    .toString()
    .split('\0');
  if (fields.length !== probes.size * 4 + 1) throw new Error('Incomplete Git ignore results.');
  const findings = [];
  for (let i = 0; i < fields.length - 1; i += 4) {
    const [source, line, pattern, path] = fields.slice(i, i + 4);
    if (tracked.has(path)) {
      findings.push([
        path,
        1,
        `${path} is already tracked. Remove it from the index, ignore it and rotate any exposed credentials.`,
      ]);
    } else if (!source || pattern.startsWith('!')) {
      const rule = '/' + basename(path);
      findings.push([
        source || probes.get(path),
        line || 1,
        `${path} can be staged${source ? ' due to this exception' : ' (no ignore rule)'}. Add ${rule} at the end of ${join(dirname(path), '.gitignore')}.`,
      ]);
    }
  }
  return { count: probes.size, findings };
}

function run() {
  const root = mkdtempSync(join(tmpdir(), 'env-guard-'));
  try {
    const { count, findings } = inspect(root);
    const clean = (value) => value.replace(/[\x00-\x1f\x7f%,:]/g, encodeURIComponent);
    for (const [file, line, message] of findings)
      console.log(`Finding ${clean(file)}:${line} ${clean(message)}`);
    for (const [file, line, message] of findings.slice(0, 50)) {
      console.log(`::error file=${clean(file)},line=${line},title=Env Guard::${clean(message)}`);
    }
    console.log('::sandbox-summary::');
    console.log(
      count
        ? `Env Guard found ${findings.length} unsafe paths out of ${count} tested.`
        : 'Skipped. No tracked env templates.',
    );
    if (findings.length > 50) console.log('First 50 annotated. See log for all findings.');
    console.log('::end-sandbox-summary::');
    return findings.length ? 1 : 0;
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

try {
  process.exitCode = run();
} catch (error) {
  console.error('Env Guard could not complete.', JSON.stringify(error.message));
  process.exitCode = 2;
}
