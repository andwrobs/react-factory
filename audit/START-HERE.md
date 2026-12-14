# Audit an application's architecture

**One owner per fact. One place to decide what happens next. A test that shows what happens when the user leaves halfway through.**

Start with a real user action. Name what the user expects, which state changes, who can change it, how long it lives and what a late response may affect. Use the application's own vocabulary.

## Prompt for an audit

> Work in this application. Read its instructions and decisions first. Use the attached START-HERE.md and REVIEW.md as a comparison. Audit only. Do not edit files, install tools, publish issues or copy configuration. Trace one representative read and write, including a failure or navigation during the write. Identify the owner and lifetime of each fact. Compare applicable rules to code and tests, credit equivalent designs and document coverage. Return prioritized tasks for confirmed gaps, open decisions and evidence limits. Stop after the report.

The application and the user's request govern the work. Discover the app roots, routing and rendering model, tools, versions, existing checks and local conventions. Record the revision and relevant working changes when available. A missing library or different folder name alone is never a failure.

## How to trace a feature

```mermaid
flowchart TD
    View["View emits intent"] --> Owner["Feature owner"]
    Owner -->|decide| Rules["Pure transition"]
    Rules -->|next state and work| Runner["Feature applies the decision"]
    Runner -->|request| Service["Service validates the reply"]
    Runner -->|progress| Render["View shows current state"]
    Service -->|result or failure| Data["Operation reconciles affected data"]
    Data --> Render
```

The same feature owns the decision and its execution. A pure transition returns
data. The feature performs the requested work. A simple read can go directly
through the existing data owner.

Use the [review checklist](REVIEW.md) to choose relevant tests and distinguish
behavioral requirements from optional framework conventions. For each path,
follow a user action all the way back to the visible result.

## What to return

1. **Scope** — identify the app, revision, requirements, owners and paths examined. Distinguish complete scans from samples. For code sweeps, name the included files, exclusions and tools. Use existing read-only checks where available. If a tool is absent, inspect manually and state the limit.
2. **Evidence** — for each rule give a verdict, a reason, target file and line, and test or observed behavior. Use **aligned**, **gap**, **not applicable**, **decision needed** or **unverified**. A missing test can establish a coverage gap. It cannot establish a runtime bug.
3. **Tasks** — for each confirmed gap name the impact, rule, current behavior, owning module, smallest change, prerequisite, acceptance test and actual local verification command when known. Group repeated symptoms by cause. Put shared prerequisites before dependent work. Separate style changes from behavior fixes.
4. **Decisions and limits** — list unresolved product choices, checks run and their results, checks skipped and why. Keep changes out of the audit.

### Example of a decision and a task

A user saves record A, navigates to B, then receives A's reply. Whether a progress indicator should follow the user is a product decision. If A's reply clears B's edits, that is a confirmed isolation bug once observed.

**Task** — bind completion to the original record. Hold A's request open, switch to B, edit B, then finish A. Verify that A's data refreshes and B's draft, selection and progress stay intact. Test rejection as well. An implementation that already passes this scenario earns credit regardless of its state library.

## Prompt to apply an approved task

> Implement only the selected finding in the application's own architecture. Reproduce the gap first. For a style rule, demonstrate a failing lint case and a passing one. For behavior, add a regression test at the owning boundary. Make the smallest change, run the focused check and the application's normal verification, then report changed paths, evidence and remaining limits. Leave unrelated decisions alone.
