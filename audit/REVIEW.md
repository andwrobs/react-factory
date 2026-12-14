# Architecture review checklist

Use this with the [audit and application prompts](START-HERE.md). Check the target's actual contracts before applying a default.

## Trace behavior

| Question | What to look for | Proof to seek |
| --- | --- | --- |
| What does navigation restore? | The URL owns shareable identity, filters and sort. The route parses them. Requests distinguish inputs that change the answer. | Deep link, reload and Back restore the expected view. |
| Where does a record come from? | One authority for remote data, such as a cache or a native loader. Services receive explicit dependencies and validate external data. | A malformed response fails at the boundary. A stale result cannot replace a newer result. |
| Who owns edits and interaction? | Form drafts stay with the form. Table behavior and timing stay with their respective owners. Keep simple visual state local. | Invalid input stays editable. Duplicate submissions are blocked. Cancel and flush have distinct outcomes. |
| What is shared, and for how long? | Share client state at the narrowest useful scope. One record's screen state ends when the record changes. Cross-screen work needs a longer lifetime. Persistence is a separate decision. | Rerender the same record, switch records during a write, then change account if supported. Check isolation and cleanup. |
| Where do decisions live? | Pages compose features. Views render and emit named actions. The feature owns sequencing. Pure transitions decide next state and work. An existing hook, store or runner performs effects. | Test transitions with plain inputs. Exercise the wired action through the view, including keyboard, focus and recovery. |
| Who finishes a write? | The operation owns settlement even after the initiating view leaves. Distinguish success, confirmed refusal and unknown outcome. Refresh affected data. | Delay the reply, leave the view and settle it. Reconcile before retrying an uncertain write, or reuse a server-supported idempotency key. |
| Can the rule regress? | Read the active lint settings, exclusions, test commands and CI steps. Check whether a violation warns or fails. | Show a violating case and a permitted case. State what still requires review. |

## Which conventions apply?

Keep behavioral requirements separate from implementation choices. Use the following defaults when adopted. Record a conflicting local rule as a decision for the owner.

- In React, bind JSX callback attributes by reference. Sweep first-party production JSX and TSX, recording test and vendor exclusions. Inspect event handlers, render props and provider factories, including component-local functions. Distinguish callbacks passed as children. Check what each action does and which test exercises it.
- With TanStack Query, use named module-level mutation option factories with explicit dependencies. Check that `mutationOptions` or equivalent typing catches option mistakes at the factory. Keep cache settlement in the operation. A hook observes a single write. Multiple parts of one screen can share a command. Progress that must remain visible across screens needs an owner that survives navigation.
- In TypeScript, model multi-step workflows with discriminated unions and pure transitions. Keep independent facts separate. A save can be in flight while a newer edit is queued.
- In JavaScript and TypeScript, always use braces around conditional and loop bodies, including early returns, single statements and multiline guards. Check the active linter or inspect the syntax directly.
- Respect the target's routing mode, rendering model, module boundaries and access controls. A server-rendered app needs its own request isolation and hydration analysis. Check for equivalent guarantees before recommending a migration.

## Inspect the boundaries

- **Read path.** Follow the route or entry point through parsing, loading, the data owner and rendering. If a loader warms a cache, verify that the view reads the same key and client. Native loader data can also be authoritative.
- **Dependencies.** A page composes features. A connected component can bind a hook to a view. Keep workflow sequencing and service calls out of views. Build services in one place, pass in their dependencies and isolate transport details. Shared UI primitives should work without importing routes or application state.
- **State.** Derive filtered lists from their owner. Give screen state a lifetime tied to the displayed subject. A store can receive narrow functions for outside operations. Test it with plain functions. Keep focus targets with the UI. Validate persisted values and isolate viewer data.
- **Actions.** Name the public intent. A consumer should not have to call setters in a particular order. For multi-step actions, test valid transitions, refused transitions, cancellation and superseded work. Verify effects through the real owner.
- **Accessibility.** Check loading, empty, error and recovery paths with labels, keyboard navigation, focus return and motion preferences. State which checks ran in a browser.
- **Style and imports.** Inspect the target's actual extensions, aliases, entry points and generated code. If adopted, check route privacy, domain ownership, kebab-case filenames, named exports with framework exceptions, type aliases, validation of unknown values and braced control flow. Use the installed equivalents of `useBlockStatements` and `noJsxPropsBind` where available. Record severity and scope. Lint alone cannot establish behavior.

## Follow a late reply

```mermaid
sequenceDiagram
    participant A as Screen A
    participant Op as Write operation
    participant Data as Data owner
    participant B as Screen B
    A->>Op: Save with A's identity
    A->>B: Navigate before the reply
    B->>B: Start a new draft
    Op->>Data: Settle and reconcile A
    Note over B: Draft intact
```

A rerender of A should preserve its draft. A change of subject should create the correct state for B. Completing A's write must not reopen A's dialog or clear B's draft. In a sign-in flow, test an expected credential refusal separately from an expired session on a protected request.

## How to decide

| Observation | Verdict and next step |
| --- | --- |
| A native loader and action keep the record fresh without a separate cache. | Aligned. Cite the read, write and post-write result. |
| The response handler clears whichever draft is open at completion. A delayed response clears the next draft. | Gap. Bind settlement to the original subject and add the delayed-response test. |
| The user might need to see progress after navigating away. | Decision needed. Confirm the product requirement before extending the lifetime. |
| The app never stores viewer data locally. | Local storage migration is not applicable. |
| The test environment cannot exercise focus return. | Unverified. Name the missing browser check. |
