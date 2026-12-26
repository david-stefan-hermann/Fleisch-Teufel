# iOS test: real Safari, real keyboard

The Playwright suite simulates the iOS keyboard. This test shows the shopping list in Safari of an iPhone
simulator with the software keyboard, on macOS runners of GitHub Actions (`.github/workflows/ios-test.yml`,
`tools/ios-test`). It is no check: it judges nothing, it leaves films, pictures and measurements. Red means
that a scenario could not be played to its end, never that the app misbehaves.

## Run it for a branch

The workflow starts with every push to a branch `ekl/ios-*`. The first line of `tools/ios-test/ref` names what
is tested (a branch, a tag or a full commit) and must be on GitHub. For the branch `ekl/eingabe`:

```bash
git fetch origin
git worktree add ../ios-eingabe -b ekl/ios-eingabe origin/ekl/ios-test && cd ../ios-eingabe
echo ekl/eingabe > tools/ios-test/ref
git commit -am "iOS test: test ekl/eingabe" && git push -u origin ekl/ios-eingabe
```

After new commits on the tested branch, run it again without a push: `gh run rerun <run id>`. It takes the
branch as it is then. GitHub often has no free macOS runner: a job without one is cancelled after about 15
minutes, `gh run rerun <run id> --failed` tries again. The two jobs (iOS 27.2 and 26.2) do the same, one of
them is enough. A manual start (`workflow_dispatch`) needs the workflow on `main`.

## Fetch the results

```bash
gh run list --branch ekl/ios-eingabe
gh run watch <run id>
gh run download <run id> -D /tmp/ios      # kept for 5 days
```

There is one folder per iOS version. Its `summary.md` has the notes of every scenario and the smallest and
largest value of each measurement. Each folder `<safari or standalone>/<scenario>` holds:

- `film.mp4`: the screen. Frames: `ffmpeg -i film.mp4 -vf fps=30,scale=300:-1 frame-%04d.png`.
- `*.png`: the screen at the named moments.
- `timeline.jsonl`: steps, events and every change of the layout; `film` is the time in the film in
  milliseconds, off by up to 3 s: the step `flash` is the red screen at the start of the film, count from
  there. A busy runner draws few frames, so a movement may be one picture only. `headOnScreen` and
  `footOnScreen` are the top of the head and the bottom of the footer, from the top edge of the visible part
  (`visualViewport`): the head stands right at 0. The page does not notice everything: a head that jumps for a
  moment while the keyboard opens shows only in the film.
- `*.xml`: the native elements (keys, menus, the bar above the keyboard).

`logs` has the output of the server and of Appium.

## How it works

`serve.mjs` stands in front of the app's server and puts `probe.js` into every page. The probe measures in
every frame and evaluates what `run.mjs` asks for, so Safari and the home screen app are driven alike. Fingers
and keys are real touches on the screen (`device.mjs`, Appium with XCUITest). A new scenario is a function in
`SCENARIOS` of `run.mjs`; every scenario starts on a list of its own with 24 entries (`seedList`, called by `runScenario`), so one that broke off spoils no other. The lists show no toasts: a step that takes something back taps "Rückgängig" in the ⋯ of the page (`UNDO_ITEM`). If WebDriverAgent is lost (port 8100 refuses), the remaining scenarios are not played and the summary says so in one line; they run in the home screen app, with `SAFARI=1` in Safari as well; `ONLY=focus-field,hold-row` in the workflow's step runs only these.
