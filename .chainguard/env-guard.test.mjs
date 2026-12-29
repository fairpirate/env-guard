import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

function project(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'guard-test-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const options = {
    cwd,
    encoding: 'utf8',
    env: { PATH: process.env.PATH, HOME: cwd, GIT_CONFIG_NOSYSTEM: '1' },
  };
  const git = (...args) => execFileSync('git', args, options);
  git('init', '--quiet', '--template=');
  cpSync(new URL('./', import.meta.url), join(cwd, '.chainguard'), { recursive: true });
  const write = (path, text = '', stage = true) => {
    mkdirSync(join(cwd, dirname(path)), { recursive: true });
    writeFileSync(join(cwd, path), text);
    if (stage) git('add', '-f', '--', path);
  };
  const run = (status) => {
    const result = spawnSync(process.execPath, ['.chainguard/env-guard.mjs'], options);
    assert.equal(result.status, status, result.stdout + result.stderr);
    return result.stdout;
  };
  return { write, run, cwd };
}

test('skip unrelated repos and distinguish missing Git metadata', (t) => {
  const { run, cwd } = project(t);
  assert.match(run(0), /Skipped/);
  rmSync(join(cwd, '.git'), { recursive: true });
  run(2);
});

test('nested exception fails on its exact line, then passes with the fix', (t) => {
  const { write, run } = project(t);
  write('web client/.env.example');
  write('.gitignore', '.env\n.env.*\n!.env.example\n');
  write('web client/.gitignore', '# accidental exception\n!.env.local\n');
  assert.match(
    run(1),
    /file=web client\/\.gitignore,line=2,.*web client\/\.env.local can be staged/,
  );
  write('web client/.gitignore', '# no exception\n');
  assert.match(run(0), /0 unsafe paths out of 3/);
});

test('personal excludes and unstaged fixes cannot mask missing protections', (t) => {
  const { write, run } = project(t);
  write('.env.sample');
  write('.env.template');
  write('.git/info/exclude', '.env*\n', false);
  write('.gitignore', '.env*\n', false);
  assert.match(run(1), /3 unsafe paths out of 3/);
});

test('tracked env remains a finding even if ignored and never prints its contents', (t) => {
  const { write, run } = project(t);
  write('.env.example');
  write('.gitignore', '.env*\n');
  write('.env', 'FAKE_VALUE_FOR_TEST');
  const log = run(1);
  assert.match(log, /already tracked/);
  assert.doesNotMatch(log, /FAKE_VALUE_FOR_TEST/);
});

test('cap annotations and keep unusual paths from injecting log commands', (t) => {
  const { write, run } = project(t);
  for (let i = 0; i < 18; i++) write(`pkg${i},\n::warning::oops/.env.example`);
  const log = run(1);
  assert.equal(log.match(/^::error /gm).length, 50);
  assert.doesNotMatch(log, /^::warning/m);
  assert.match(log, /54 unsafe paths/);
});
