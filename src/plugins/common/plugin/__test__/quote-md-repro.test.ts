import { beforeEach, describe, expect, it } from 'vitest';

import Editor from '@/editor-kernel';
import { CommonPlugin } from '@/plugins/common';
import { MarkdownPlugin } from '@/plugins/markdown/plugin';
import type { IEditor } from '@/types';

describe('quote markdown export', () => {
  let kernel: IEditor;

  beforeEach(() => {
    kernel = Editor.createEditor();
    kernel.registerPlugins([CommonPlugin, MarkdownPlugin]);
    kernel.initNodeEditor();
  });

  it('prefixes every line of a multi-paragraph quote', () => {
    kernel.setDocument('json', {
      root: {
        children: [
          {
            type: 'quote',
            version: 1,
            direction: 'ltr',
            format: '',
            indent: 0,
            children: [
              {
                type: 'paragraph',
                version: 1,
                direction: 'ltr',
                format: '',
                indent: 0,
                textFormat: 0,
                textStyle: '',
                children: [
                  {
                    type: 'text',
                    text: '第一行引用',
                    version: 1,
                    detail: 0,
                    format: 0,
                    mode: 'normal',
                    style: '',
                  },
                ],
              },
              {
                type: 'paragraph',
                version: 1,
                direction: 'ltr',
                format: '',
                indent: 0,
                textFormat: 0,
                textStyle: '',
                children: [
                  {
                    type: 'text',
                    text: '第二行引用',
                    version: 1,
                    detail: 0,
                    format: 0,
                    mode: 'normal',
                    style: '',
                  },
                ],
              },
            ],
          },
          {
            type: 'paragraph',
            version: 1,
            direction: 'ltr',
            format: '',
            indent: 0,
            textFormat: 0,
            textStyle: '',
            children: [
              {
                type: 'text',
                text: '引用后正文',
                version: 1,
                detail: 0,
                format: 0,
                mode: 'normal',
                style: '',
              },
            ],
          },
        ],
        direction: 'ltr',
        format: '',
        indent: 0,
        type: 'root',
        version: 1,
      },
    });

    const md = String(kernel.getDocument('markdown'));
    expect(md).toMatch(/>\s*第一行引用/);
    expect(md).toMatch(/>\s*第二行引用/);
    expect(md).toContain('引用后正文');
  });

  it('roundtrips multi-line blockquote from markdown without dropping lines', () => {
    const md = `> 第一行\n> 第二行\n> 第三行\n\n正文\n`;
    kernel.setDocument('markdown', md);
    const out = String(kernel.getDocument('markdown'));
    expect(out).toMatch(/>\s*第一行/);
    expect(out).toMatch(/>\s*第二行/);
    expect(out).toMatch(/>\s*第三行/);
    expect(out).toContain('正文');
  });

  it('keeps existing quote content after inserting text that contains >', () => {
    const initial = `前言\n\n> 已有引用内容在这里\n\n后文段落\n`;
    kernel.setDocument('markdown', initial);
    const mid = String(kernel.getDocument('markdown'));
    const withInsert = `${mid.trimEnd()}\n\n插入一段含 > 的文本 price > 100\n`;
    kernel.setDocument('markdown', withInsert);
    const out = String(kernel.getDocument('markdown'));
    expect(out).toContain('已有引用内容在这里');
    expect(out).toContain('price > 100');
  });

  it('export then reimport multi-para quote keeps lines inside the quote', () => {
    kernel.setDocument('json', {
      root: {
        children: [
          {
            type: 'quote',
            version: 1,
            direction: 'ltr',
            format: '',
            indent: 0,
            children: [
              {
                type: 'paragraph',
                version: 1,
                direction: 'ltr',
                format: '',
                indent: 0,
                textFormat: 0,
                textStyle: '',
                children: [
                  {
                    type: 'text',
                    text: '第一行引用',
                    version: 1,
                    detail: 0,
                    format: 0,
                    mode: 'normal',
                    style: '',
                  },
                ],
              },
              {
                type: 'paragraph',
                version: 1,
                direction: 'ltr',
                format: '',
                indent: 0,
                textFormat: 0,
                textStyle: '',
                children: [
                  {
                    type: 'text',
                    text: '第二行引用',
                    version: 1,
                    detail: 0,
                    format: 0,
                    mode: 'normal',
                    style: '',
                  },
                ],
              },
            ],
          },
        ],
        direction: 'ltr',
        format: '',
        indent: 0,
        type: 'root',
        version: 1,
      },
    });
    const md = String(kernel.getDocument('markdown'));
    kernel.setDocument('markdown', md);
    const again = String(kernel.getDocument('markdown'));
    expect(again).toMatch(/>\s*第二行引用/);
    const json = kernel.getDocument('json') as unknown as {
      root: { children: Array<{ type: string }> };
    };
    expect(json.root.children.filter((c) => c.type === 'quote')).toHaveLength(1);
  });
});
