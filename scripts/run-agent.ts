#!/usr/bin/env bun

// Minimal script to run the agent once with your message.
// Usage examples:
//   bun scripts/run-agent.ts --message "Explain this repo"
//   bun scripts/run-agent.ts -m openai/gpt-4o-mini -a build --message "List key modules"
//   echo "Refactor utils" | bun scripts/run-agent.ts -m google/gemini-2.0-flash-exp

import yargs from "yargs"
import { hideBin } from "yargs/helpers"
import path from "path"

import { Instance } from "../src/project/instance"
import { Session } from "../src/session"
import { SessionPrompt } from "../src/session/prompt"
import { Provider } from "../src/provider/provider"
import { Agent } from "../src/agent/agent"
import { Identifier } from "../src/id"

const argv = await yargs(hideBin(process.argv))
  .option("model", {
    alias: "m",
    type: "string",
    describe: "Model to use in the format provider/model (ex: openai/gpt-4o-mini, google/gemini-2.0-flash-exp, groq/llama-3.3-70b-versatile)",
  })
  .option("agent", {
    alias: "a",
    type: "string",
    default: "build",
    describe: "Agent to use (defaults to 'build')",
  })
  .option("cwd", {
    type: "string",
    describe: "Run the agent as if started inside this directory (defaults to current working directory)",
  })
  .option("message", {
    alias: "q",
    type: "string",
    describe: "Message to send (falls back to stdin if not provided)",
  })
  .help()
  .parse()

async function main() {
  // Prefer explicit message flag, then stdin if piped
  let message = argv.message ?? ""
  if (!process.stdin.isTTY && !message) {
    message = (await Bun.stdin.text()).trim()
  }
  if (!message) {
    console.error("Provide --message or pipe input via stdin.")
    process.exit(1)
  }

  const cwd = argv.cwd ? path.resolve(argv.cwd) : process.cwd()
  await Instance.provide(cwd, async () => {
    // Resolve agent and model
    const agent = await Agent.get(argv.agent!)
    const { providerID, modelID } = await (async () => {
      if (argv.model) return Provider.parseModel(argv.model)
      if (agent?.model) return agent.model
      return Provider.defaultModel()
    })()

    // Create a session and send the prompt
    const session = await Session.create()
    const messageID = Identifier.ascending("message")

    const result = await SessionPrompt.prompt({
      sessionID: session.id,
      messageID,
      agent: agent?.name ?? "build",
      model: { providerID, modelID },
      parts: [
        {
          id: Identifier.ascending("part"),
          type: "text",
          text: message,
        },
      ],
    })

    // Print the last text response (if any)
    const textParts = [...result.parts].filter((p: any) => p.type === "text") as any[]
    const lastText = textParts.map((p: any) => p.text).join("\n\n").trim()

    const toolParts = [...result.parts].filter(
      (p: any) => p.type === "tool" && p.state && p.state.status === "completed",
    ) as any[]

    if (lastText) {
      console.log(lastText)
    }

    if (toolParts.length) {
      if (lastText) console.log("\n\n")
      for (const part of toolParts) {
        const title = part.state?.title || part.tool
        const output = part.state?.output || ""
        console.log(`== ${title} ==`)
        if (output) console.log(output.trim())
        console.log("")
      }
    }

    if (!lastText && !toolParts.length) {
      console.log("(No textual reply; the model may have taken actions without a final message.)")
    }
  })
}

await main()
