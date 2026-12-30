import {
  $createParagraphNode,
  $createTextNode,
  $getRoot,
  $getSelection,
  $isElementNode,
  $isRangeSelection,
  KEY_ARROW_DOWN_COMMAND,
  KEY_ARROW_UP_COMMAND,
} from 'lexical';
import { beforeEach, describe, expect, it } from 'vitest';

import Editor from '@/editor-kernel';
import { CommonPlugin } from '@/plugins/common';
import type { IEditor } from '@/types';

let kernel: IEditor;
let lexical: NonNullable<ReturnType<IEditor['getLexicalEditor']>>;

function selectionSnapshot() {
  return lexical.getEditorState().read(() => {
    const selection = $getSelection();
    if (!$isRangeSelection(selection)) return null;
    return {
      collapsed: selection.isCollapsed(),
      text: selection.getTextContent(),
    };
  });
}

function dispatchArrow(key: 'ArrowDown' | 'ArrowUp', shiftKey: boolean): boolean {
  let handled = false;
  lexical.update(
    () => {
      handled = lexical.dispatchCommand(
        key === 'ArrowDown' ? KEY_ARROW_DOWN_COMMAND : KEY_ARROW_UP_COMMAND,
        new KeyboardEvent('keydown', { key, shiftKey }),
      );
    },
    { discrete: true },
  );
  return handled;
}

beforeEach(() => {
  kernel = Editor.createEditor();
  kernel.registerPlugins([CommonPlugin]);
  lexical = kernel.initNodeEditor()!;
  lexical.update(
    () => {
      const root = $getRoot();
      root.clear();
      const first = $createParagraphNode();
      first.append($createTextNode('第一行文字ABC'));
      const second = $createParagraphNode();
      second.append($createTextNode('第二行文字DEF'));
      const third = $createParagraphNode();
      third.append($createTextNode('第三行文字GHI'));
      root.append(first, second, third);
      first.selectEnd();
    },
    { discrete: true },
  );
});

describe('arrow keys preserve text selections', () => {
  it('does not consume Shift+ArrowDown, so the browser can extend the selection', () => {
    expect(dispatchArrow('ArrowDown', true)).toBe(false);
    // dispatchCommand 不执行浏览器默认的扩展选区；保留原来的折叠光标，等待浏览器处理。
    expect(selectionSnapshot()).toMatchObject({ collapsed: true });
  });

  it('does not consume Shift+ArrowUp, so the browser can extend the selection', () => {
    lexical.update(
      () => {
        $getRoot().getChildAtIndex(1)?.selectStart();
      },
      { discrete: true },
    );
    expect(dispatchArrow('ArrowUp', true)).toBe(false);
    expect(selectionSnapshot()).toMatchObject({ collapsed: true });
  });

  it('does not consume ArrowDown when a range is selected', () => {
    lexical.update(
      () => {
        const first = $getRoot().getChildAtIndex(0);
        if ($isElementNode(first)) first.select(0, first.getChildrenSize());
      },
      { discrete: true },
    );
    expect(dispatchArrow('ArrowDown', false)).toBe(false);
  });

  it('ArrowDown without Shift still moves a collapsed caret to the next paragraph', () => {
    expect(dispatchArrow('ArrowDown', false)).toBe(true);
    expect(selectionSnapshot()).toMatchObject({ collapsed: true });
  });
});
