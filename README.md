# opencode (Core package only)

Developer-friendly coding agent with CLI, TUI, HTTP server, and a toolkit for reading/editing code, running shell commands, and integrating LSP — all scoped to your chosen working directory.

This repo is Bun + TypeScript. It dynamically loads model providers (OpenAI, Gemini, Groq, etc.) and lazily installs their SDKs into a cache directory on demand.

## Prerequisites

- Bun v1.2+ installed: https://bun.sh
- Git (recommended for repo detection, snapshots, diffs)

## Install

```bash
bun install
```

That’s it. The agent will auto-create its data/config/state folders under XDG paths on first run.

## Quick Start (one-shot agent)

We provide a small script to run a single agent turn and print the output.

```bash
# Set a provider API key (choose one) and run

# OpenAI
export OPENAI_API_KEY=sk-... \
&& bun scripts/run-agent.ts -m openai/gpt-4o-mini --message "Summarize this project"

# Google Gemini
export GOOGLE_GENERATIVE_AI_API_KEY=AIza... \
&& bun scripts/run-agent.ts -m google/gemini-2.5-flash --message "List files in src"

# Groq
export GROQ_API_KEY=gsk_... \
&& bun scripts/run-agent.ts -m groq/llama-3.3-70b-versatile --message "Plan refactor steps"
```

- Run in a specific directory (agent tools are sandboxed to this working dir):

```bash
bun scripts/run-agent.ts --cwd /path/to/project \
  -m openai/gpt-4o-mini \
  --message "What changed since last commit?"
```

- Choose an agent (defaults to `build`):

```bash
bun scripts/run-agent.ts -a build -m google/gemini-2.5-pro --message "Add CI status badge"
```

The script prints both text replies and completed tool outputs (e.g. file listings, command output). If there’s no textual reply, you’ll still see tool results.

## Interactive Chat (multi‑turn)

Use the interactive script to keep chatting in the same session.

```bash
# Start a new chat session inside a project
export OPENAI_API_KEY=sk-...
bun scripts/chat-agent.ts --cwd /path/to/project -m openai/gpt-4o-mini

# Continue an existing session
bun scripts/chat-agent.ts --session SES_xxx

# Optional: choose agent (defaults to build)
bun scripts/chat-agent.ts -a build -m google/gemini-2.5-pro --cwd /path/to/project
```

- Commands while chatting:
  - `/session`: print the current session id
  - `/exit`: quit the chat
- Prints assistant text and completed tool outputs each turn.
- Session history and context are preserved across turns.

## Where to put API keys

Fastest is environment variables before each run:

- OpenAI: `OPENAI_API_KEY`
- Google Gemini: `GOOGLE_GENERATIVE_AI_API_KEY`
- Groq: `GROQ_API_KEY`
- Anthropic: `ANTHROPIC_API_KEY`
- OpenRouter: `OPENROUTER_API_KEY`
- Vercel AI Gateway: `VERCEL_AI_API_KEY`

For persistent usage, add to your shell profile (`~/.zshrc`, `~/.bashrc`) or export from a local `.env` (manually `source` it; this project does not auto-load `.env`).

You can also store credentials via the CLI (persisted in `~/.local/share/opencode/auth.json`):

```bash
bun src/index.ts auth login
```

## CLI (full features)

The full CLI is at `src/index.ts` (yargs-based). Examples:

```bash
# Start the TUI inside your project
bun src/index.ts tui [project]

# One-shot prompt with streaming output and tool printing
bun src/index.ts run -m openai/gpt-4o-mini -- "Explain the main modules"

# Run a headless HTTP server (OpenAPI at /doc)
bun src/index.ts serve --port 0 --hostname 127.0.0.1

# Manage credentials
bun src/index.ts auth login
bun src/index.ts auth list

# List available models (provider/model)
bun src/index.ts models
```

## Configuration

Project-level config: place `opencode.jsonc` (or `opencode.json`) in your repo; global config: `~/.config/opencode/config.json`.

Examples:

```jsonc
// opencode.jsonc
{
  // Default model for this project
  "model": "openai/gpt-4o-mini",

  // Agent overrides (tools and permissions)
  "agent": {
    "build": {
      // Disable a tool globally for this agent
      "tools": { "write": false },
      // Require approval for edits; restrict bash
      "permission": {
        "edit": "ask",
        "bash": { "*": "allow", "rm *": "ask" },
        "webfetch": "allow"
      }
    }
  }
}
```

Tip: You can define agents/commands via Markdown files in `.opencode/agent/*.md` and `.opencode/command/**/*.md`. See `src/config.ts` for details.

## Safety & Tooling

- Tools operate only within the working directory you run in (`--cwd` or current dir).
- Write/Edit tools enforce a read-before-write policy to prevent clobbering files you didn’t inspect.
- Bash tool validates command patterns and paths; risky operations can be set to ask/deny.
- LSP integration provides diagnostics after edits to help catch issues early.

## Logs & Data

- Logs: `~/.local/share/opencode/log` (auto-rotating). Add `--print-logs` to print to stderr instead.
- Data/State/Cache: managed under XDG paths (see `src/global.ts`).

## Troubleshooting

- First run may log a storage migration ENOENT — that’s benign.
- Model SDKs auto-install into `~/.cache/opencode` when needed.
- Ensure your API key matches the provider and you’re using a valid `provider/model` pair.

## Architecture

See `docs/ARCHITECTURE.md` for a deep dive into message flow, context building, tool execution, permissions, storage, and server/TUI integration.

## License

Open source under the project’s repository terms.
