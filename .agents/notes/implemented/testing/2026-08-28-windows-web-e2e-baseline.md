# Agent Note: Web e2e fixtures replay on Windows hosts

Status: implemented

English | [中文](2026-08-28-windows-web-e2e-baseline.zh.md)

## Problem

`DSH_SNAPSHOT=replay pnpm run test:web` failed 39 of 326 tests on a Windows host while passing in CI on Linux. Three baseline causes, none tied to product code: realizing a seed fixture substituted `{{cwd}}` into the fixture JSONL without JSON string escaping, so a drive path (`B:\...`) broke the header's `JSON.parse`; the persisted-replay comparison compared `clientTimeZone` verbatim, so any host outside the recorder's `Asia/Shanghai` zone diverged on every fixture with a user message; and the shipped-composition spec expected `bash` unconditionally although the base layer mounts `pwsh` instead of `bash` on win32.

## Decision

`realizeSeedFixture` escapes the substituted cwd for the JSON string context (backslashes and quotes) at the single substitution site; the placeholder only ever occurs inside JSON strings, so the realized fixture parses on every platform. `normalizeWebSessionVolatiles` replaces every `clientTimeZone` string with the `{{clientTimeZone}}` placeholder on both compared sides, making the recorded zone volatile like session ids — committed fixtures stay byte-identical. The persisted replay comparison feeds `cwdAliases` with the doubled-separator spelling of the workspace path, because the persisted runtime-context snapshot stores its text JSON-escaped on every platform and a Windows drive path therefore appears with doubled backslashes inside the message text. `normalizeAria` applies the same doubled-separator spelling before the basename token, for regions that render stored instruction text. `shipped-composition.e2e.ts` derives the shell tool name, background command, and job id from `process.platform` (`bash`/`printf` on POSIX, `pwsh`/`echo` on win32) and keeps `pwsh` in sorted position inside the expected roster; `plugin-config.e2e.ts` reads the terminal timeout default the same way.

Eleven scenarios whose recorded fixtures or pinned goldens bind the POSIX `bash` surface stay POSIX-only through `describe.skipIf(process.platform === 'win32')` with a reason comment: the base layer replaces that surface with `pwsh` on win32, so the recorded prompts, pinned system prompt, and bash tool rows cannot replay there until a win32-recorded fixture set exists. The platform-aware expectations above stay active on every host because the shipped composition is a real Windows surface worth exercising.

## Alternatives considered

**Rewrite the committed fixtures to escape their own paths.** Rejected: the placeholders are the portability mechanism; escaping belongs where a host-specific value enters the fixture text, not in every recorded file.

**Pin the Playwright context `timezoneId` to `Asia/Shanghai`.** Rejected for the replay lane: pages are created independently in dozens of specs, so the pin needs enforcement at every creation site, while the normalizer already owns both compared sides in one place. A pin remains available for scenarios that must observe a specific zone.

**Platform-skip the shipped-composition scenarios on win32.** Rejected: the composition is a real shipped surface on Windows; asserting its win32 roster exercises it instead of conceding it.

## Consequences

The replay lane no longer requires a Linux host: fixture realization, persisted-replay comparison, and the shipped-roster assertion are host-independent. The normalizer's placeholder also makes future recordings portable — a fixture recorded on any zone replays on every other. Scenarios that need a specific zone to be model-visible still must pin it explicitly.
