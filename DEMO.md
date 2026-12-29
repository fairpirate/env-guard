# A private path exposed by one line

[Watch the narrated demo](https://github.com/fairpirate/env-guard/blob/main/demo.mp4) · [Download MP4](https://raw.githubusercontent.com/fairpirate/env-guard/main/demo.mp4) · [Inspect PR #1](https://github.com/fairpirate/env-guard/pull/1)

This 68-second walkthrough uses the Git files and Chainguard summaries from our December 29, 2026 rehearsal. The screens present the recorded results with synthetic narration. We used an empty template, never a real credential.

| Commit | Hosted Check | What changed |
| --- | --- | --- |
| [6696d98](https://github.com/fairpirate/env-guard/commit/6696d98) | [Failed](https://github.com/fairpirate/env-guard/runs/162577152964) | Line 4 of `env-demo/.gitignore` allowed `.env.local`. One of three paths was exposed. |
| [fdf749d](https://github.com/fairpirate/env-guard/commit/fdf749d) | [Passed](https://github.com/fairpirate/env-guard/runs/162577440538) | Removing that one line protected all three paths. The Check stayed unchanged. |

## Walking through the result

Teams often share a sample configuration file. The first three rules keep private files out of Git and make an exception for the example. The last line accidentally makes a second exception.

```diff
 /.env
 /.env.*
 !/.env.example
-!/.env.local
```

Env Guard asks Git how the staged rules handle hypothetical private filenames. It catches this issue even when there is no private file to scan. After removing the last line, Git ignores all three private paths and still allows the public example.

Use the [installation and reproduction guide](README.md) to try both cases in a disposable checkout. Repositories without recognized templates skip the probe.
