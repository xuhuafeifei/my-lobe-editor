import { $getRoot, $getSelection, $isRangeSelection } from 'lexical';
import { beforeEach, describe, expect, it } from 'vitest';

import Editor from '@/editor-kernel';
import { CodePlugin } from '@/plugins/code';
import { CommonPlugin } from '@/plugins/common';
import { MarkdownPlugin } from '@/plugins/markdown/plugin';
import type { IEditor } from '@/types';

/**
 * 「先把结构敲完，再往中间填内容」：
 * 一个键一个字符，不改变原生输入；配对完整且内容非空时自动定型。
 */
describe('inline pairing：结构敲完再填内容', () => {
  let kernel: IEditor;
  let lexical: NonNullable<ReturnType<IEditor['getLexicalEditor']>>;

  beforeEach(() => {
    kernel = Editor.createEditor();
    kernel.registerPlugins([CommonPlugin, MarkdownPlugin, CodePlugin]);
    const editor = kernel.initNodeEditor();
    if (!editor) throw new Error('no lexical editor');
    lexical = editor;
    kernel.setDocument('markdown', 'abc');

    // 光标放到句末并补一个空格起头
    lexical.update(
      () => {
        $getRoot().getLastChild()?.selectEnd();
        const sel = $getSelection();
        if ($isRangeSelection(sel)) sel.insertText(' ');
      },
      { discrete: true },
    );
  });

  const typeText = (text: string) =>
    lexical.update(
      () => {
        const sel = $getSelection();
        if ($isRangeSelection(sel)) sel.insertText(text);
      },
      { discrete: true },
    );

  /** 把光标插到段落末尾文本节点内、从尾部回溯 back 个字符的位置 */
  const setCaretFromEnd = (back: number) =>
    lexical.update(
      () => {
        const p = $getRoot().getLastChild();
        if (!p) return;
        const textNodes = p.getAllTextNodes();
        const last = textNodes.at(-1);
        if (!last) return;
        const sel = $getSelection();
        if (!$isRangeSelection(sel)) return;
        const offset = Math.max(0, last.getTextContentSize() - back);
        sel.anchor.set(last.getKey(), offset, 'text');
        sel.focus.set(last.getKey(), offset, 'text');
        sel.dirty = true;
      },
      { discrete: true },
    );

  const getText = () =>
    lexical
      .getEditorState()
      .read(() => $getRoot().getTextContent())
      .replaceAll('\uFEFF', '');
  const getMd = () => String(kernel.getDocument('markdown'));

  it('敲四个星号保持字面量，不被提前吃掉', () => {
    typeText('****');
    expect(getText()).toBe('abc ****');
  });

  it('**** 中间填 2 后自动变加粗', () => {
    typeText('****');
    // 光标在末尾，往回退 2 个字符 → 落在中间
    setCaretFromEnd(2);
    typeText('2');

    expect(getText()).toBe('abc 2');
    expect(getMd()).toContain('**2**');
  });

  it('`` 中间填 2 后自动变行内代码', () => {
    typeText('``');
    setCaretFromEnd(1);
    typeText('2');

    expect(getText()).toBe('abc 2');
    expect(getMd()).toContain('`2`');
  });

  it('** 中间填 2 后自动变斜体', () => {
    typeText('**');
    setCaretFromEnd(1);
    typeText('2');

    expect(getText()).toBe('abc 2');
    expect(getMd()).toContain('*2*');
  });

  it('空配对不转换，可以继续往里填', () => {
    typeText('``');
    expect(getText()).toBe('abc ``');
  });
});
