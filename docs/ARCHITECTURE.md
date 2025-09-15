# Architecture

This document explains how the core agent works: how a message flows through the system, how context is built, how tools are invoked, and how state is persisted.

## High-Level Overview

- Orchestrator: `src/session/prompt.ts` runs a single agent “turn”, streaming the model’s output and invoking tools until a final assistant reply is produced.
- Context: `src/session/system.ts` constructs system prompts (provider rules, environment, repo tree, custom instructions). History is read from storage, compacted when needed.
- Providers: `src/provider/*` loads model catalogs, config overrides, auto-installs SDKs via Bun, and applies provider-specific transforms.
- Tools: `src/tool/*` define read/write/edit/bash/webfetch/ls/grep/glob/LSP helpers. `src/tool/registry.ts` exposes provider-ready schemas and enablement logic.
- State: `src/storage.ts` persists sessions/messages/parts; `src/snapshot.ts` tracks git-based snapshots and diffs. `src/bus.ts` emits events for TUI/HTTP clients.
- Entry points: CLI (`src/index.ts`, `src/cli/cmd/*.ts`), server (`src/server/server.ts`), and a minimal script (`scripts/run-agent.ts`).

## Sequence (One Turn)

```
User -> (CLI/Script/Server)
  -> Instance.provide(cwd)
  -> Session.create / touch
  -> createUserMessage(parts)
  -> resolve agent + model (Config, flags, defaults)
  -> resolveSystemPrompt(header + provider + environment + custom)
  -> resolveTools (agent.tools, permissions, provider quirks)
  -> while true:
       streamText(messages = system + history + user)
         for event in stream:
           - reasoning-start/delta/end  -> save ReasoningPart
           - tool-input-* / tool-call  -> create/mark ToolPart running
           - tool-result/error         -> complete ToolPart; persist
           - text-start/delta/end      -> assemble TextPart
           - start-step/finish-step    -> usage(cost,tokens), snapshot patch
           - finish                    -> finalize assistant message
       if finish reason == tool-calls: continue
       else break
  -> return final MessageV2.WithParts
```

## Context Building

- System prompt (`src/session/system.ts`):
  - `header(providerID)`: provider quirks (e.g., Anthropic spoof header).
  - `provider(modelID)`: tailored instructions per model family (GPT, Gemini, Claude, etc.).
  - `environment()`: cwd, platform, date, optional repo tree via ripgrep.
  - `custom()`: loads `AGENTS.md`, `CLAUDE.md`, or configured instruction files.
  - Coalesced into at most 2 system messages for caching.
- History (`src/session/index.ts`, `src/session/message-v2.ts`):
  - `Session.messages()` loads stored messages/parts.
  - `MessageV2.filterSummarized()` drops pre-summary history.
  - `SessionCompaction.run()` summarizes when context nears limits.

## Model & Provider Layer

- Catalog (`src/provider/models.ts`): loads providers/models from models.dev (cached under `~/.cache/opencode`).
- Resolution (`src/provider/provider.ts`):
  - Merge config overrides (`Config.provider`), env keys, and custom loaders.
  - Lazy-install SDKs with Bun into cache; construct `LanguageModel` with provider options.
  - Choose default/small models (e.g., for cheap title generation).
- Transforms (`src/provider/transform.ts`): normalize tool-call IDs, add caching hints, adjust parameters and token budgeting per provider.

## Tools & Permissions

- Registry (`src/tool/registry.ts`): enumerates built-in tools, adapts schemas by provider (OpenAI/Azure/Gemini nuances), calculates enablement based on agent permissions.
- Definitions (`src/tool/*.ts`):
  - `read`, `write`, `edit`, `patch`, `bash`, `grep`, `glob`, `ls`, `webfetch`, LSP helpers.
  - Safety:
    - Paths confined to `Instance.directory`.
    - Read-before-write via `src/file/time.ts` (must read a file before overwriting).
    - `Permission.ask(...)` prompts for “ask” policies (edit/bash/webfetch).

## Streaming & Persistence

- Streaming processor (`src/session/prompt.ts`):
  - Consumes `streamText().fullStream` events; persists every change immediately via `Session.updateMessage`/`Session.updatePart`.
  - Step boundaries compute tokens/cost (`Session.getUsage`) and attach snapshot patch diffs (`src/snapshot.ts`).
  - Emits `Bus` events (`src/bus.ts`) for UI/server to observe progress.
- Storage (`src/storage.ts`):
  - JSON persistence under `~/.local/share/opencode/storage` with coarse-grained locking.
  - Sessions, messages, and parts are addressable keys; lists and updates supported.

## Permissions Flow

- Agent policies (`src/agent/agent.ts`, `src/config.ts`):
  - `edit: allow|ask|deny`, `webfetch: allow|ask|deny`, `bash: { pattern -> allow|ask|deny }`.
- Runtime prompts (`src/permission.ts`):
  - `Permission.ask(...)` creates a pending request; clients approve via server route `/session/:id/permissions/:permissionID` with `once|always|reject`.

## Concurrency & Queuing

- Per-session lock (`src/session/prompt.ts`): prevents overlapping turns; new prompts queue until the current finishes.
- Abort controller released at end; queued requests resolve.

## Data Model (MessageV2)

- `Info`: discriminated by `role` (`user`|`assistant`).
- `Part`: discriminated by `type`: `text`, `reasoning`, `tool`, `snapshot`, `patch`, `step-start`, `step-finish`, `file`, `agent`.
- Tool part state: `pending` → `running` → `completed|error` with input/output/metadata/time.
- Stored under `message` and `part` keys in the storage namespace.

## Server & TUI

- Server (`src/server/server.ts`): Hono routes with OpenAPI (`/doc`), live events via SSE (`/event`), session CRUD, prompt/command/shell, permissions, tool listing/registration.
- TUI (`src/cli/cmd/tui.ts`): launches a local binary, proxies RPC via `/tui/*`, and subscribes to SSE for updates.

## Extensibility

- Add a tool: create `src/tool/mytool.ts`, export via registry, define Zod `parameters` and `execute`.
- Provider override: edit `opencode.jsonc` `provider.{id}.models` and `provider.{id}.options`.
- Agent config: add Markdown `.opencode/agent/*.md` or set `config.agent.*` to tune permissions, tools, prompt, and model.

