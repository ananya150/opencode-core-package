import { Format } from "../format"
import { LSP } from "../lsp"
import { Instance } from "../project/instance"
import { Share } from "../share"
import { Snapshot } from "../snapshot"

export async function bootstrap<T>(directory: string, cb: () => Promise<T>) {
  return Instance.provide(directory, async () => {
    Share.init()
    Format.init()
    LSP.init()
    Snapshot.init()
    const result = await cb()
    await Instance.dispose()
    return result
  })
}
