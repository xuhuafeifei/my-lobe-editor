import { $getRoot, $getSelection, $isRangeSelection, KEY_DOWN_COMMAND } from 'lexical';
import { beforeEach, describe, expect, it } from 'vitest';

import Editor from '@/editor-kernel';
import { CodePlugin } from '@/plugins/code';
import { CommonPlugin } from '@/plugins/common';
import { MarkdownPlugin } from '@/plugins/markdown/plugin';
import type { IEditor } from '@/types';

/**
 * 复现用户流程：先把标记两侧敲完（`**|**`），再在中间输内容，最后离开配对时应升级为格式节点。
 */
describe('inline marker 先输结构再填内容', () => {
  let kernel: IEditor;
  let lexical: NonNullable<ReturnType<IEditor['getLexicalEditor']>>;

  beforeEach(() => {
    kernel = Editor.createEditor();
    kernel.registerPlugins([CommonPlugin, MarkdownPlugin, CodePlugin]);
    const editor = kernel.initNodeEditor();
    if (!editor) throw new Error('no lexical editor');
    lexical = editor;
    kernel.setDocument('markdown', 'abc');

    // 光标放到句末并补一个空格起头（setDocument 会 trim 尾部空格）
    lexical.update(
      () => {
        $getRoot().getLastChild()?.selectEnd();
        const sel = $getSelection();
        if ($isRangeSelection(sel)) sel.insertText(' ');
      },
      { discrete: true },
    );
  });

  /** 标记键走 KEY_DOWN_COMMAND（与真实键盘一致） */
  const pressMarker = (key: string) =>
    lexical.dispatchCommand(KEY_DOWN_COMMAND, {
      key,
      metaKey: false,
      ctrlKey: false,
      altKey: false,
      shiftKey: false,
      isComposing: false,
      preventDefault: () => {},
    } as unknown as KeyboardEvent);

  /** 普通字符直接插入（真实输入法的行为） */
  const typeText = (text: string) =>
    lexical.update(
      () => {
        const sel = $getSelection();
        if ($isRangeSelection(sel)) sel.insertText(text);
      },
      { discrete: true },
    );

  const getText = () =>
    lexical
      .getEditorState()
      .read(() => $getRoot().getTextContent())
      // 行内代码节点带 \uFEFF 光标占位符
      .replaceAll('\uFEFF', '');
  const getMd = () => String(kernel.getDocument('markdown'));
  const caret = () =>
    lexical.getEditorState().read(() => {
      const sel = $getSelection();
      return $isRangeSelection(sel) ? sel.anchor.offset : -1;
    });

  const moveToEnd = () =>
    lexical.update(
      () => {
        $getRoot().getLastChild()?.selectEnd();
      },
      { discrete: true },
    );

  it('敲两次 * 形成配对，光标居中', () => {
    pressMarker('*');
    pressMarker('*');

    expect(getText()).toBe('abc ****');
    expect(caret()).toBe(6);
  });

  it('**|** 中间输入 2，离开配对后变加粗', () => {
    pressMarker('*');
    pressMarker('*');
    typeText('2');
    expect(getText()).toBe('abc **2**');

    moveToEnd();

    expect(getText()).toBe('abc 2');
    // 加粗在 markdown 里导出为 **2**
    expect(getMd()).toContain('**2**');
  });

  it('`|` 中间输入 2，离开配对后变行内代码', () => {
    pressMarker('`');
    typeText('2');
    expect(getText()).toBe('abc `2`');

    moveToEnd();

    expect(getText()).toBe('abc 2');
    // 行内代码导出为 `2`
    expect(getMd()).toContain('`2`');
  });

  it('*|* 中间输入 2，离开配对后变斜体', () => {
    pressMarker('*');
    typeText('2');
    expect(getText()).toBe('abc *2*');

    moveToEnd();

    expect(getText()).toBe('abc 2');
    expect(getMd()).toContain('*2*');
  });

  it('敲到闭合符位置时跳过，不重复插入', () => {
    pressMarker('*');
    typeText('2');
    // 光标在 *2|* 位置，再敲 * 应跳过而非插入
    pressMarker('*');

    expect(getText()).toBe('abc 2');
    expect(getMd()).toContain('*2*');
  });
});
