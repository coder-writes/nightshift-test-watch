# Night Shift · Test Watch

[**Open the agent dashboard**](https://rawcdn.githack.com/coder-writes/nightshift-test-watch/538579989ff0911f7b10dd2dc4fc847273c516c0/dashboard/index.html) · [Run the agents on GitHub](https://github.com/coder-writes/nightshift-test-watch/actions/workflows/agents.yml)

Night Shift adds missing pytest coverage to a small parcel-pricing project while its maintainer is away. The morning report links each proposed test to its plan, exact coverage delta, review commit, and branch analysis when SonarQube is connected.

[![Watch the 68-second recovery replay](demo/cover.png)](https://rawcdn.githack.com/coder-writes/nightshift-test-watch/538579989ff0911f7b10dd2dc4fc847273c516c0/dashboard/index.html?watch=1)

[Watch in 1080p](https://rawcdn.githack.com/coder-writes/nightshift-test-watch/538579989ff0911f7b10dd2dc4fc847273c516c0/dashboard/index.html?watch=1) · [Download MP4 (8.6 MB)](https://github.com/coder-writes/nightshift-test-watch/raw/refs/heads/main/demo/night-shift.mp4) · [Download source and evidence](https://github.com/coder-writes/nightshift-test-watch/archive/refs/heads/main.zip)

## Dashboard

Choose **Open the page** if the hosting service displays a notice. The dashboard loads a verified recovery run with all 19 events, the coverage change and a video. It also checks GitHub for the most recent hosted job.

To run a new job, a repository maintainer adds `GEMINI_API_KEY` to [GitHub Actions secrets](https://github.com/coder-writes/nightshift-test-watch/settings/secrets/actions) once. Select **Run agents** in the dashboard, open the workflow and choose **Run workflow** on `main`. The job runs Omega and Tirion on a GitHub-hosted Linux machine. The dashboard refreshes the status on return. A successful run publishes a sanitized event summary to the `agent-runs` branch and attaches the proposed patch and report to the run.

The dashboard is static. To use a GitHub Pages domain, select **GitHub Actions** in [Settings → Pages](https://github.com/coder-writes/nightshift-test-watch/settings/pages), then start the [Pages workflow](https://github.com/coder-writes/nightshift-test-watch/actions/workflows/pages.yml). PowerShell packages the dashboard and checks the site after deployment.

## A real recovery run

On December 21, 2026, the planner identified an untested zero-item branch. The recovery test killed process 3999 just after planning. Process 4076 resumed at the edit step. Tirion drafted a test for `batch_count(0, 4)`, pytest passed all three tests, and combined statement and branch coverage increased from **52% to 60%**.

[Recovery console output](evidence/recovery.txt) · [Early morning report](evidence/report-in-progress.md)

The 68-second Full HD replay uses the recorded events, edited timing and an original instrumental score. UTC timestamps are from the log. The evidence came from the original Cloud checkout. Its local commit IDs predate this public repository. The report captures the first job of an unattended run. Six-hour completion and the SonarQube gate are still unverified.

## How the agents work

1. **Coverage planner** runs on Omega with Gemini Flash-Lite. It reads the baseline branch coverage and chooses from a bounded queue of edge cases.
2. **Test executor** runs on Omega and calls headless Tirion with the same model. It hands Tirion one concrete test scenario. Tirion returns Python, and Night Shift validates and writes one new pytest file in an isolated worktree.
3. **Verification** runs pytest and measures line and branch coverage against the parent commit. A successful job makes one test-only review commit. Completed jobs form a chain of review branches. The report lists failed and unassigned cases.
4. **Recovery** uses Omega's on-disk workflow checkpoints. The same shift ID resumes at the next incomplete step. Files and branch commits are reused after interruption.

## Record a fresh run

To rebuild the replay, install FFmpeg and the DejaVu fonts, then run `python -m pip install Pillow numpy` and `python demo/render.py` from the repository root. This replaces the MP4 and cover and creates a local contact sheet for review.

The [Recovery demo workflow](https://github.com/coder-writes/nightshift-test-watch/actions/workflows/demo.yml) checks the recorded events and decodes the MP4. To capture a new live run, add `GEMINI_API_KEY` as a GitHub Actions repository secret, choose **Run workflow** on `main`, and leave recording enabled. The recorder captures 1920×1080 at 30 fps. It opens a terminal on an isolated display, shows the installed Tirion version, and streams events while the recovery test runs. Download the **night-shift-live** artifact for the MP4, log, and report. The job accepts recordings up to three minutes long.

## Setup

Clone the repository using Git before running the agents. The ZIP is suitable for inspecting the code and playing the demo.

Requires Node.js 22.18 or newer, Python 3.12, Git, Bash, Linux with `flock`, and the Tirion CLI.

```bash
npm ci
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
npm run check
```

Install [Tirion](https://www.tirioncode.com/docs/quickstart/) and set `GEMINI_API_KEY` in your runner's secret settings. The local environment variables are listed in [.env.example](.env.example). Set `TIRION_BIN` if Tirion is outside your PATH. The default model is `gemini-3.5-flash-lite`. Use `NIGHTSHIFT_MODEL` to select another Gemini model available to your account.

The runner reads `main` to establish its baseline. Use a Git clone on Linux or WSL with a writable home directory.

## Run and verify

```bash
npm run shift -- smoke --once
npm run verify:resume
npm run shift -- overnight --unattended
```

- The first command runs one live job using your Gemini key.
- The recovery command starts a separate live shift, waits until Omega has durably checkpointed the plan and entered the next step, then sends `SIGKILL`. It resumes the same shift ID and asserts that planning ran once and the resumed job produced one commit. The interruption uses a pause in the test command only.
- The unattended command runs up to five distinct jobs over six hours, with a heartbeat every 30 seconds even when the queue is empty. Run it on a machine that stays awake for the full window. A restart or observed heartbeat gap starts a fresh six-hour evidence window while retaining previous jobs.
- Reuse an ID with the same mode and model to resume. Choose a new ID for a new run. Per-shift locks prevent two writers from using the same state concurrently.

Look in `.nightshift/<shift-id>/morning-report.md` and `.nightshift/<shift-id>/shift.jsonl`. Each job directory contains the validated plan, checkpoint, before/after coverage and proposal. To review the final proposal in a shift, run `git diff main..nightshift/<shift-id>-<job-number>`. Runtime state is ignored by Git.

## SonarQube

Import the public submission repository into the event's SonarQube setup and assign the event's quality gate. For GitHub Actions, configure the `SONAR_TOKEN` secret and set `SONAR_PROJECT_KEY` and `SONAR_ORGANIZATION` as repository variables. The workflow runs a scan on `main` and waits for that gate.

For local per-job scanning, configure a SonarScanner executable and set `SONAR_TOKEN` and `SONAR_PROJECT_KEY`. Set `SONAR_ORGANIZATION` for SonarQube Cloud and `SONAR_HOST_URL` for a custom server. Branch analysis must be available in the connected project. The report uses the gate returned for the scanner's exact analysis ID. A missing connection is reported as `NOT_CONFIGURED`. Scanner or API errors appear as `CHECK_FAILED`. Review the proposal, merge approved changes and verify the gate on `main` for submission.

## Submission evidence

Use the public repository URL, the event's passing SonarQube project on `main`, and the JSONL log from a completed six-hour run. Record a demo of at most three minutes that shows Tirion, both Omega agents and the live pull-the-plug test. The [Night Shift rules](https://www.wemakedevs.org/hackathons/nightshift/rules) also require the feedback form.

Licensed under the Apache License 2.0.
