import { mergeRegister } from '@lexical/utils';
import {
  $getSelection,
  $isRangeSelection,
  $isTextNode,
  COMMAND_PRIORITY_CRITICAL,
  KEY_DOWN_COMMAND,
  type LexicalEditor,
  type NodeKey,
  type TextNode,
} from 'lexical';

import type { IMarkdownShortCutService } from '../service/shortcut';
import { $runTextFormatTransformers } from '../service/transformers';
import {
  INLINE_PAIR_MARKERS,
  type InlinePairMarker,
  findPendingPair,
  resolveMarkerAction,
} from '../utils/inline-pair';

type FormatTransformers = Readonly<
  Record<string, ReadonlyArray<{ format?: ReadonlyArray<string>; tag: string }>>
>;

/** 代码块 / 行内代码 / 代码高亮里不做配对 */
function $inCodeContext(): boolean {
  const selection = $getSelection();
  if (!$isRangeSelection(selection)) return false;

  let node: ReturnType<typeof selection.anchor.getNode> | null = selection.anchor.getNode();
  while (node) {
    const type = node.getType();
    if (type === 'code' || type === 'codeInline' || type === 'code-highlight') return true;
    node = node.getParent();
  }
  return false;
}

/**
 * 行内标记自动配对 —— 「先把结构输完，再往里填内容」。
 *
 * - 输入 `` ` `` → `` `|` ``；输入 `*` → `*|*`；再敲一次 `*` → `**|**`
 * - 光标留在配对内，直接敲内容
 * - 敲到闭合符位置自动跳过
 * - 光标一离开配对，复用既有 text-format 转换定型：
 *   `` `x` `` → 行内代码、`*x*` → 斜体、`**x**` → 加粗
 *
 * 不受影响：``` 围栏、`* ` 列表、`***` 分割线、`2*3` 这类紧贴字母数字的星号、反斜杠转义。
 */
export function registerInlinePairing(
  editor: LexicalEditor,
  service: IMarkdownShortCutService,
): () => void {
  const transformers = (
    service as unknown as { textFormatTransformersByTrigger: FormatTransformers }
  ).textFormatTransformersByTrigger;

  /** 仍在输入中的配对所在文本节点；光标离开时收尾 */
  let pendingKey: NodeKey | null = null;

  return mergeRegister(
    editor.registerCommand(
      KEY_DOWN_COMMAND,
      (event) => {
        const marker = event.key as InlinePairMarker;
        if (!INLINE_PAIR_MARKERS.includes(marker)) return false;
        if (event.metaKey || event.ctrlKey || event.altKey) return false;
        // IME 组字期间不干预
        if (event.isComposing || editor.isComposing()) return false;

        const plan = editor.getEditorState().read(() => {
          if ($inCodeContext()) return null;

          const selection = $getSelection();
          if (!$isRangeSelection(selection) || !selection.isCollapsed()) return null;
          if (selection.anchor.type !== 'text') return null;

          const node = selection.anchor.getNode();
          if (!$isTextNode(node) || node.hasFormat('code')) return null;

          return resolveMarkerAction(node.getTextContent(), selection.anchor.offset, marker);
        });

        if (!plan) return false;

        event.preventDefault();

        editor.update(
          () => {
            const selection = $getSelection();
            if (!$isRangeSelection(selection)) return;

            const key = selection.anchor.key;

            if (plan.type === 'typeover') {
              // 光标右侧已有闭合标记：跳过它并立即定型，不再插入重复字符
              selection.anchor.set(key, plan.caret, 'text');
              selection.focus.set(key, plan.caret, 'text');
              selection.dirty = true;

              const node = selection.anchor.getNode();
              if ($isTextNode(node)) {
                $runTextFormatTransformers(node as TextNode, plan.caret, transformers as never);
              }
              pendingKey = null;
              return;
            }

            selection.insertText(plan.text);
            // insertText 可能切分/替换文本节点，取插入后的实际 key
            const after = $getSelection();
            if (!$isRangeSelection(after) || after.anchor.type !== 'text') {
              pendingKey = null;
              return;
            }
            const newKey = after.anchor.key;
            after.anchor.set(newKey, plan.caret, 'text');
            after.focus.set(newKey, plan.caret, 'text');
            after.dirty = true;
            pendingKey = newKey;
          },
          { discrete: true },
        );

        return true;
      },
      COMMAND_PRIORITY_CRITICAL,
    ),

    // 光标离开配对（方向键 / 点到别处 / 回车）时收尾
    editor.registerUpdateListener(({ editorState }) => {
      if (!pendingKey) return;

      const key = pendingKey;
      const node = editorState._nodeMap.get(key);
      if (!$isTextNode(node)) {
        pendingKey = null;
        return;
      }

      const caret = editorState.read(() => {
        const selection = $getSelection();
        if (
          $isRangeSelection(selection) &&
          selection.isCollapsed() &&
          selection.anchor.key === key &&
          selection.anchor.type === 'text'
        ) {
          return selection.anchor.offset;
        }
        return null;
      });

      const pair = findPendingPair(node.getTextContent(), caret, transformers);
      if (!pair) {
        // 配对未成形（只敲了开标记）或已转换过；光标已离开就不再跟踪
        if (caret === null) pendingKey = null;
        return;
      }
      // 光标仍停在配对内：用户还在填内容
      if (caret !== null && caret <= pair.closeEnd) return;

      pendingKey = null;

      editor.update(
        () => {
          const live = editorState._nodeMap.get(key);
          if (!$isTextNode(live)) return;
          $runTextFormatTransformers(live as TextNode, pair.closeEnd + 1, transformers as never);
        },
        { discrete: true },
      );
    }),
  );
}
