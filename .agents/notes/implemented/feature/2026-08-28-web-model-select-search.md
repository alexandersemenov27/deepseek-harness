# Agent Note: Model picker search filters a large catalog locally

Status: implemented

English | [中文](2026-08-28-web-model-select-search.zh.md)

## Problem

A catalog with many provider groups and models made the composer's `/model` picker and the popup's drill-in model list a hunt: the rows were never filtered by what the user wanted, so a fifty-model roster demanded scrolling past everything the user did not mean. Every open re-rendered the whole list with no way to narrow it from the keyboard or the mouse.

## Decision

`@deepseek-ai/dsh-client-ui-model-selection` adds a local search field pinned above the scrolling model list in `ModelSelect`. Typing normalizes the query (trim + lowercase) and filters the visible rows against the model display name, the raw model id, and the group name; a row survives when any of the three contains the query. An empty query shows every model, exactly as before. The current-selection index and the trigger label keep reading the unfiltered `choices` so a filtered pane never re-derives the seat's selection, and opening or closing the menu resets the query so a stale filter cannot paint a later open.

The popup exposes a non-modal dialog around the search control and the current pane; each actionable row list keeps its menu semantics, so the searchbox is not a menu descendant. Opening and pane changes focus the first available control in the active pane, falling back to the dialog when a pane has none; keyboard closure and accepted selections restore the trigger. The searchbox owns its text-editing keys before the popup's delegated key handler sees them: `Escape` clears a non-empty query while preserving the model pane and focus, `ArrowUp` and `ArrowDown` keep their native input behavior, and a second `Escape` with an empty query bubbles to the existing drilled-pane back action. A query whose normalized form matches nothing renders the localized `search.noResults` message in place of the usual empty-model message. The two new keys (`search.placeholder`, `search.noResults`) join the existing `zh` and `en` dictionaries; a third locale is out of scope here until its own enum lands upstream.

## Alternatives considered

**Filter only during a request bound to the directory store.** Rejected: the filter is purely presentational — it changes which rows render, never which model a selection names — so it belongs in the component's local state, not in a store that other surfaces read.

**Reuse the popup's existing `filterOptions` instead of a new field.** Rejected: `PopupSelectView` already localizes its own search, but `ModelSelect` has no such surface and adding a shared helper would couple the two selection UIs ahead of any demonstrated need.

**Add the search to the shared `/model` popup only.** Rejected: the popup already supports search; the gap is the composer picker, which is the surface a user reaches when building a prompt.

## Consequences

A duplicate or near-duplicate model name in a group is now reachable by query instead of by pure scroll, and a catalog that grows does not grow the picker's cost to navigate. The trade-off is one more input in the picker, which is hidden behind the menu and auto-reset on open, so the common no-search path is unchanged. Because the filter is local state, a selection is never made unavailable by a query: the trigger label and the selected row still come from the full catalog.
