import type { SerializedEditorState, SerializedLexicalNode } from 'lexical';
import { describe, expect, it } from 'vitest';

import { parseMarkdownToLexical } from '@/plugins/markdown/data-source/markdown/parse';

import { computeLexicalDiffRows } from './compute';

/**
 * 模拟编辑器 live `editor.getEditorState().toJSON()` 吐出的块
 *（字段比 MD 再解析更「满」：indent/direction/textFormat/mode…）
 */
function editorParagraph(text: string): SerializedLexicalNode {
  return {
    children: [
      {
        detail: 0,
        format: 0,
        mode: 'normal',
        style: '',
        text,
        type: 'text',
        version: 1,
      },
    ],
    direction: 'ltr',
    format: '',
    indent: 0,
    textFormat: 0,
    textStyle: '',
    type: 'paragraph',
    version: 1,
  } as unknown as SerializedLexicalNode;
}

function editorHeading(text: string, tag = 'h1'): SerializedLexicalNode {
  return {
    children: [
      {
        detail: 0,
        format: 0,
        mode: 'normal',
        style: '',
        text,
        type: 'text',
        version: 1,
      },
    ],
    direction: 'ltr',
    format: '',
    indent: 0,
    tag,
    type: 'heading',
    version: 1,
  } as unknown as SerializedLexicalNode;
}

function editorState(children: SerializedLexicalNode[]): SerializedEditorState {
  return {
    root: {
      children,
      direction: 'ltr',
      format: '',
      indent: 0,
      type: 'root',
      version: 1,
    },
  } as unknown as SerializedEditorState;
}

/** 与 overwriteAll 相同：MD → Lexical JSON（无 kernel 时走 parseMarkdownToLexical） */
function mdToEditorState(md: string): SerializedEditorState {
  return { root: parseMarkdownToLexical(md, {}) } as SerializedEditorState;
}

/** overwriteAll 实际会落成 hunk 的行（equal 不算） */
function hunkKinds(oldState: SerializedEditorState, md: string) {
  const rows = computeLexicalDiffRows(oldState, mdToEditorState(md));
  return rows.filter((r) => r.kind !== 'equal').map((r) => r.kind);
}

function allKinds(oldState: SerializedEditorState, md: string) {
  return computeLexicalDiffRows(oldState, mdToEditorState(md)).map((r) => r.kind);
}

describe('overwriteAll diff: editor JSON vs MD-parsed JSON', () => {
  it('screenshot case: only last paragraph becomes a hunk', () => {
    // 编辑器里已是标题 + 三段；人眼红 untitled 变小只是 DiffChrome 用纯文本画旧行
    const fromEditor = editorState([
      editorHeading('untitled'),
      editorParagraph('这是段落 1'),
      editorParagraph('这是段落 2'),
      editorParagraph('这是段落 3'),
    ]);

    const agentMd = `# untitled

这是段落 1

这是段落 2

这是段落 4
`;

    // 先确认 MD 侧确实是 heading + 3 paragraph（同源路径）
    expect(mdToEditorState(agentMd).root.children?.map((c) => c.type)).toEqual([
      'heading',
      'paragraph',
      'paragraph',
      'paragraph',
    ]);

    expect(allKinds(fromEditor, agentMd)).toEqual(['equal', 'equal', 'equal', 'modify']);
    expect(hunkKinds(fromEditor, agentMd)).toEqual(['modify']);
  });

  it('same prose with only editor-meta drift → no hunks', () => {
    const fromEditor = editorState([
      editorHeading('untitled'),
      editorParagraph('这是段落 1'),
      editorParagraph('这是段落 2'),
    ]);
    const agentMd = `# untitled

这是段落 1

这是段落 2
`;
    expect(hunkKinds(fromEditor, agentMd)).toEqual([]);
  });

  it('real title type change p→h1 still yields a hunk, without dirtying following equals', () => {
    const fromEditor = editorState([
      editorParagraph('untitled'),
      editorParagraph('这是段落 1'),
      editorParagraph('这是段落 2'),
      editorParagraph('这是段落 3'),
    ]);
    const agentMd = `# untitled

这是段落 1

这是段落 2

这是段落 4
`;
    expect(allKinds(fromEditor, agentMd)).toEqual(['modify', 'equal', 'equal', 'modify']);
    expect(hunkKinds(fromEditor, agentMd)).toEqual(['modify', 'modify']);
  });
});
