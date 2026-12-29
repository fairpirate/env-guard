# Env Guard

[Watch the 68-second demo](https://github.com/fairpirate/env-guard/blob/main/demo.mp4) · [See the failed and fixed runs](DEMO.md) · [Download MP4](https://raw.githubusercontent.com/fairpirate/env-guard/main/demo.mp4)

**Can a teammate accidentally commit a local password file after this PR?** Env Guard asks Git before anyone creates the file. Look for `presubmit / env-guard / canaries` on your pull request.

A common mistake is adding `!.env.local` while trying to share an example configuration. A secret scanner has nothing to find yet. Env Guard reports the exception and its line number, even if the file does not exist.

## Install

Copy the folder from the unpacked project into a Git repository connected to [Chainguard Checks](https://www.chainguard.dev/docs/chainguard/checks/).

```sh
cp -R .chainguard /path/to/repo/
cd /path/to/repo
chainctl checks validate .
node .chainguard/env-guard.mjs
node --test .chainguard/env-guard.test.mjs
```

If you already have Checks, keep your files and merge only the new files. If you use the flat layout with `.chainguard/ci.yaml`, place `ci/env-guard.yaml` alongside it as `.chainguard/env-guard.yaml` and keep the scripts in `.chainguard/`. Commit the added files for PR runs.

- The workflow requests Git and Node.js 22. No npm install, tokens, services or outbound hosts are needed.
- Defaults work in any language. Change `privateNames` in `env-guard.mjs` if your team uses other private filenames. Use literal basenames. Adjust `template` for other naming conventions.
- The Check fails on all findings in the staged snapshot, including pre-existing ones. Add `advisory: true` under `canaries` for a warning-only rollout.

## How it works

1. Git lists staged paths. Each directory with a tracked `.env.example`, `.env.sample` or `.env.template` gets three probes for `.env`, `.env.local` and `.env.production.local`.
2. Env Guard copies only relevant staged `.gitignore` blobs to an isolated temporary Git repository. Personal excludes, uncommitted edits and symlink targets stay out. It passes hypothetical names to `git check-ignore`. It never opens env files or templates.
3. A tracked private path fails even when ignored. An exception points to the matching rule. A missing rule points to the template at line 1. The log lists every finding and annotates the first 50.

Exit code 0 means clean or skipped because there are no templates. Code 1 means a policy finding. Code 2 means the check could not complete. Use UTF-8 Git paths. The Check does not scan history, detect secret values or cover directories without templates.

## Reproduce the save

In a disposable Git checkout with Env Guard installed, run the following commands from the root. The example uses an empty template and never creates credentials.

```sh
mkdir env-demo
touch env-demo/.env.example
printf '/.env\n/.env.*\n!/.env.example\n!/.env.local\n' > env-demo/.gitignore
git add -f env-demo/.gitignore env-demo/.env.example
node .chainguard/env-guard.mjs
```

Expect a failure on line 4 of `env-demo/.gitignore`. Remove the broad permission for the private file while keeping the public template available.

```sh
printf '/.env\n/.env.*\n!/.env.example\n' > env-demo/.gitignore
git add env-demo/.gitignore
node .chainguard/env-guard.mjs
```

The same three paths now pass. If a private file was previously committed, remove it from Git tracking and rotate any exposed credentials.

## Credits and license

The workflow and reporting conventions follow the [Chainguard examples](https://github.com/erikaheidi/checks-examples/tree/main/lint/repo-hygiene). Env Guard's Git probes and tests are original. The [MIT license](LICENSE) covers Env Guard only.
