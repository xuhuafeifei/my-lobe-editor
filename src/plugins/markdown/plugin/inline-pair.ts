import { mergeRegister } from '@lexical/utils';
import {
  $createRangeSelection,
  $getNodeByKey,
  $getSelection,
  $isRangeSelection,
  $isTextNode,
  $setSelection,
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

  let node = selection.anchor.getNode();
  while (node) {
    const type = node.getType();
    if (type === 'code' || type === 'codeInline' || type === 'code-highlight') return true;
    node = node.getParent() as typeof node;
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
  /**
   * 惰性读取：各插件在 MarkdownPlugin.onInit 之后才注册自己的 text-format 标记
   * （例如 CodePlugin 的 `` ` ``），提前取快照会漏掉后注册的标记。
   */
  const getTransformers = (): FormatTransformers =>
    (service as unknown as { textFormatTransformersByTrigger?: FormatTransformers })
      .textFormatTransformersByTrigger ?? {};

  /** 仍在输入中的配对所在文本节点 */
  const pendingKeys = new Set<NodeKey>();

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
                $runTextFormatTransformers(node as TextNode, plan.caret, getTransformers() as never);
              }
              pendingKeys.delete(key);
              return;
            }

            selection.insertText(plan.text);

            // insertText 可能切分/替换文本节点，取插入后的实际 key
            const after = $getSelection();
            if (!$isRangeSelection(after) || after.anchor.type !== 'text') return;

            const newKey = after.anchor.key;
            after.anchor.set(newKey, plan.caret, 'text');
            after.focus.set(newKey, plan.caret, 'text');
            after.dirty = true;
            pendingKeys.add(newKey);
          },
          { discrete: true },
        );

        return true;
      },
      COMMAND_PRIORITY_CRITICAL,
    ),

    // 光标离开配对（方向键 / 点到别处 / 回车）时收尾
    editor.registerUpdateListener(({ editorState }) => {
      if (pendingKeys.size === 0) return;

      /** 本轮需要定型的目标 */
      const commits: Array<{ caret: number | null; key: NodeKey }> = [];

      editorState.read(() => {
        const selection = $getSelection();
        const caretKey =
          $isRangeSelection(selection) &&
          selection.isCollapsed() &&
          selection.anchor.type === 'text'
            ? selection.anchor.key
            : null;
        const caretOffset =
          $isRangeSelection(selection) && selection.isCollapsed()
            ? selection.anchor.offset
            : null;

        for (const key of pendingKeys) {
          const node = $getNodeByKey(key);
          if (!$isTextNode(node)) {
            pendingKeys.delete(key);
            continue;
          }

          const caret = caretKey === key ? caretOffset : null;
          const pair = findPendingPair(node.getTextContent(), caret, getTransformers());


          // 配对还没成形（只敲了开标记 / 已被转换）
          if (!pair) {
            // 光标已离开该节点，不必再盯
            if (caret === null) pendingKeys.delete(key);
            continue;
          }

          // 光标仍在配对内：用户还在填内容
          if (caret !== null && caret <= pair.closeEnd) continue;


          commits.push({ caret, key });
        }
      });

      if (commits.length === 0) return;

      editor.update(
        () => {
          for (const { caret, key } of commits) {
            pendingKeys.delete(key);

            const live = $getNodeByKey(key);
            if (!$isTextNode(live)) continue;

            const pair = findPendingPair(live.getTextContent(), caret, getTransformers());
            if (!pair) continue;


            const converted = $runTextFormatTransformers(
              live as TextNode,
              pair.closeEnd + 1,
              getTransformers() as never,
            );
            if (!converted) continue;

            // 光标原本停在配对之后：按删掉的标记长度回推，保持原位
            if (caret === null) continue;
            const shifted = caret - pair.tagLength * 2;
            if (shifted < 0) continue;

            const next = $createRangeSelection();
            next.anchor.set(key, shifted, 'text');
            next.focus.set(key, shifted, 'text');
            next.dirty = true;
            $setSelection(next);
          }
        },
        { discrete: true },
      );
    }),
  );
}
