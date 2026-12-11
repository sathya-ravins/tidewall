# 3. Solid 1.9 and TypeScript 6.0, not the newest majors

Date: 2026-12-11

## Status

Accepted

## Context

When the project started, the newest releases older than seven days (the cooldown used
for every dependency) were Solid 2.0.4 and TypeScript 7.0.2.

- `vite-plugin-solid` 2.11.17 and `eslint-plugin-solid` 0.20.1 declare `solid-js ^1.7.2`.
  Solid 2 changes reactivity semantics (async-first, different effect scheduling), so
  running it through a plugin built for 1.x is not a safe guess.
- `typescript-eslint` 8.74.0 supports `typescript >=4.8.4 <6.1.0`.

## Decision

Use `solid-js` 1.9.20 and `typescript` 6.0.3. Dependabot ignores Solid majors and
TypeScript majors and minors until the tooling catches up.

## Consequences

A later upgrade to Solid 2 touches every component. The components use only
`createSignal`, `createEffect`, `onCleanup`, `For` and `Show`, which keeps that work small.
