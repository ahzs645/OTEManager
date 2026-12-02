import { CrepeBuilder } from '@milkdown/crepe/builder'
import { linkTooltip } from '@milkdown/crepe/feature/link-tooltip'
import { listItem } from '@milkdown/crepe/feature/list-item'
import { placeholder } from '@milkdown/crepe/feature/placeholder'
import { table } from '@milkdown/crepe/feature/table'
import { topBar } from '@milkdown/crepe/feature/top-bar'
import { editorViewCtx, serializerCtx } from '@milkdown/kit/core'
import { $prose, replaceAll } from '@milkdown/kit/utils'
import { Plugin } from '@milkdown/kit/prose/state'

export async function createWritingEditor(root: HTMLElement, initial: string, onChange: (markdown: string) => void) {
  let replacing = false
  const instance = new CrepeBuilder({ root, defaultValue: initial })
    .addFeature(topBar)
    .addFeature(linkTooltip)
    .addFeature(listItem)
    .addFeature(table)
    .addFeature(placeholder, { text: 'Start writing the article…', mode: 'doc' })
  instance.editor.use($prose((ctx) => new Plugin({
    view: () => ({
      update(view, previous) {
        if (replacing || view.state.doc.eq(previous.doc)) return
        onChange(ctx.get(serializerCtx)(view.state.doc))
      },
    }),
  })))
  try {
    await instance.create()
    instance.editor.action((ctx) => {
      const { dom } = ctx.get(editorViewCtx)
      dom.setAttribute('role', 'textbox')
      dom.setAttribute('aria-label', 'Article text')
      dom.setAttribute('aria-multiline', 'true')
    })
  } catch (error) {
    await instance.destroy().catch(() => {})
    throw error
  }
  return {
    destroy: instance.destroy,
    setReadOnly(readOnly: boolean) {
      instance.editor.action((ctx) => {
        const view = ctx.get(editorViewCtx)
        if (view.editable === !readOnly) return
        view.setProps({ editable: () => !readOnly })
        view.dom.setAttribute('aria-readonly', String(readOnly))
      })
    },
    replace(markdown: string) {
      replacing = true
      try {
        instance.editor.action(replaceAll(markdown))
      } finally {
        replacing = false
      }
    },
  }
}
