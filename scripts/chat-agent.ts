#!/usr/bin/env bun

// Interactive chat runner that keeps using the same session so you can
// continue the conversation turn-by-turn in your terminal.
//
// Examples:
//   bun scripts/chat-agent.ts --cwd /path/to/project -m openai/gpt-4o-mini
//   bun scripts/chat-agent.ts --session SES_ID_FROM_PREV_RUN
//
// Commands while chatting:
//   /exit        Quit
//   /session     Print the current session id

import yargs from "yargs"
import { hideBin } from "yargs/helpers"
import path from "path"
import { createInterface } from "readline"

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
    describe: "Model to use in the format provider/model (ex: openai/gpt-4o-mini, google/gemini-2.5-pro, groq/llama-3.3-70b-versatile)",
  })
  .option("agent", {
    alias: "a",
    type: "string",
    default: "build",
    describe: "Agent to use (defaults to 'build')",
  })
  .option("cwd", {
    type: "string",
    describe: "Run the agent inside this directory (defaults to current working directory)",
  })
  .option("session", {
    type: "string",
    describe: "Existing session id to continue (if omitted, a new one is created)",
  })
  .help()
  .parse()

function printResult(result: any) {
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
}

async function main() {
  const cwd = argv.cwd ? path.resolve(argv.cwd) : process.cwd()
  await Instance.provide(cwd, async () => {
    // Resolve agent and model once; can be overridden per-turn if needed
    const agent = await Agent.get(argv.agent!)
    const { providerID, modelID } = await (async () => {
      if (argv.model) return Provider.parseModel(argv.model)
      if (agent?.model) return agent.model
      return Provider.defaultModel()
    })()

    // Get or create a session we will reuse for all user turns
    const session = await (async () => {
      if (argv.session) return Session.get(argv.session)
      return Session.create()
    })()

    console.log(`Session: ${session.id}`)
    console.log("Type your message. Use /exit to quit.\n")

    const rl = createInterface({ input: process.stdin, output: process.stdout })

    async function ask(query: string) {
      return await new Promise<string>((resolve) => rl.question(query, (ans) => resolve(ans)))
    }

    while (true) {
      const msg = (await ask("You> ")).trim()
      if (!msg) continue
      if (msg === "/exit") break
      if (msg === "/session") {
        console.log(session.id)
        continue
      }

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
            text: msg,
          },
        ],
      })

      printResult(result)
      console.log("")
    }

    rl.close()
  })
}

await main()

