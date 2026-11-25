import { mergeRegister } from '@lexical/utils';
import {
  $getSelection,
  $isRangeSelection,
  $isTextNode,
  COLLABORATION_TAG,
  HISTORIC_TAG,
  type LexicalEditor,
  type NodeKey,
  type TextNode,
} from 'lexical';

import type { IMarkdownShortCutService } from '../service/shortcut';
import { $runTextFormatTransformers } from '../service/transformers';
import { findCompletePair } from '../utils/inline-pair';

type FormatTransformers = Readonly<
  Record<string, ReadonlyArray<{ format?: ReadonlyArray<string>; tag: string }>>
>;

/**
 * 「先把结构敲完，再往中间填内容」。
 *
 * 不在按键阶段做任何干预 —— 一个键就是一个字符，跟原生输入完全一致：
 * - 敲 `*` `*` `*` `*` 得到字面量 `****`
 * - 光标移到中间敲 `2`，成为 `**2**`
 *
 * 只在更新后检查：一旦出现**内容非空**的完整配对，就复用既有 text-format
 * 转换定型（`**x**` → 加粗、`*x*` → 斜体、`` `x` `` → 行内代码）。
 *
 * 空内容（`` `` `` / `****`）不算，用户还要继续往里填；
 * 代码块 / 行内代码体内不参与。
 */
export function registerInlinePairing(
  editor: LexicalEditor,
  service: IMarkdownShortCutService,
): () => void {
  /** 惰性读取：MarkdownPlugin.onInit 之后 CodePlugin 才注册 `` ` `` 等标记 */
  const getTransformers = (): FormatTransformers =>
    (service as unknown as { textFormatTransformersByTrigger?: FormatTransformers })
      .textFormatTransformersByTrigger ?? {};

  return mergeRegister(
    editor.registerUpdateListener(({ editorState, tags }) => {
      // 撤销/重做与协同产生的变更不再二次加工
      if (tags.has(HISTORIC_TAG) || tags.has(COLLABORATION_TAG)) return;
      if (editor.isComposing()) return;

      const target = editorState.read((): { closeEnd: number; key: NodeKey } | null => {
        const selection = $getSelection();
        if (!$isRangeSelection(selection) || !selection.isCollapsed()) return null;
        if (selection.anchor.type !== 'text') return null;

        const node = selection.anchor.getNode();
        if (!$isTextNode(node) || node.hasFormat('code')) return null;

        // 代码块 / 行内代码体内不参与
        let parent: typeof node | null = node;
        while (parent) {
          const type = parent.getType();
          if (type === 'code' || type === 'codeInline' || type === 'code-highlight') return null;
          parent = parent.getParent() as typeof node | null;
        }

        const pair = findCompletePair(node.getTextContent(), getTransformers());
        if (!pair) return null;
        // 光标在配对之前（例如刚点到行首），不动
        if (selection.anchor.offset < pair.contentStart) return null;

        return { closeEnd: pair.closeEnd, key: node.getKey() };
      });

      if (!target) return;

      editor.update(
        () => {
          const live = editorState._nodeMap.get(target.key);
          if (!$isTextNode(live)) return;
          // 把光标视作紧贴闭合标记之后，复用既有转换
          $runTextFormatTransformers(
            live as TextNode,
            target.closeEnd + 1,
            getTransformers() as never,
          );
        },
        { discrete: true },
      );
    }),
  );
}
