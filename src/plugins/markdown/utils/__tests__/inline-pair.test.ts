import { describe, expect, it } from 'vitest';

import { findPendingPair, resolveMarkerAction } from '../inline-pair';

/** 与 MarkdownPlugin / CodePlugin 注册的 text-format 标记保持一致 */
const TRANSFORMERS = {
  '*': [{ format: ['bold'], tag: '**' }, { format: ['italic'], tag: '*' }],
  '`': [{ tag: '`' }],
};

describe('resolveMarkerAction / 行内代码', () => {
  it('空位置敲 ` 补成一对，光标居中', () => {
    expect(resolveMarkerAction('', 0, '`')).toEqual({ caret: 1, text: '``', type: 'wrap' });
  });

  it('配对内敲到闭合反引号时跳过，不重复插入', () => {
    expect(resolveMarkerAction('``', 1, '`')).toEqual({ caret: 2, type: 'typeover' });
  });

  it('句中出现时开新配对', () => {
    expect(resolveMarkerAction('abc ', 4, '`')).toEqual({ caret: 5, text: '``', type: 'wrap' });
  });

  it('行首第三个反引号让位给 ``` 围栏', () => {
    expect(resolveMarkerAction('``', 2, '`')).toBeNull();
  });

  it('紧跟字母时不配对，保住 a`b 这类纯文本', () => {
    expect(resolveMarkerAction('a', 1, '`')).toBeNull();
  });
});

describe('resolveMarkerAction / 星号', () => {
  it('行首第一个星号让位给 `* ` 列表', () => {
    expect(resolveMarkerAction('', 0, '*')).toBeNull();
    expect(resolveMarkerAction('abc\n', 4, '*')).toBeNull();
  });

  it('行首已有 * 时补成加粗对', () => {
    expect(resolveMarkerAction('*', 1, '*')).toEqual({ caret: 2, text: '***', type: 'wrap' });
  });

  it('句中出现时补成斜体对', () => {
    expect(resolveMarkerAction('abc ', 4, '*')).toEqual({ caret: 5, text: '**', type: 'wrap' });
  });

  it('配对内敲到闭合星号时跳过', () => {
    // `**2|**`：光标前无星号、右侧是闭合 `**` → 跳过 2 个
    expect(resolveMarkerAction('**2**', 3, '*')).toEqual({ caret: 5, type: 'typeover' });
    // `*2|*`：斜体的闭合星号 → 跳过 1 个
    expect(resolveMarkerAction('*2*', 2, '*')).toEqual({ caret: 3, type: 'typeover' });
  });

  it('`*|*` 再敲 * 升级成加粗对', () => {
    expect(resolveMarkerAction('abc **', 5, '*')).toEqual({ caret: 6, text: '**', type: 'wrap' });
  });

  it('紧跟数字时不配对，保住 2*3', () => {
    expect(resolveMarkerAction('2', 1, '*')).toBeNull();
  });
});

describe('findPendingPair', () => {
  it('光标越过闭合标记后能识别出待定型片段', () => {
    expect(findPendingPair('`code`x', 7, TRANSFORMERS)).toEqual({
      closeEnd: 5,
      closeStart: 5,
      tagLength: 1,
    });
  });

  it('光标仍在配对内时不转换', () => {
    expect(findPendingPair('`cod', 4, TRANSFORMERS)).toBeNull();
    expect(findPendingPair('`code`', 4, TRANSFORMERS)).toBeNull();
  });

  it('空内容保持字面量，方便继续敲', () => {
    expect(findPendingPair('``x', 3, TRANSFORMERS)).toBeNull();
    expect(findPendingPair('****x', 5, TRANSFORMERS)).toBeNull();
  });

  it('识别加粗对', () => {
    expect(findPendingPair('**bold**x', 9, TRANSFORMERS)).toMatchObject({ tagLength: 2 });
  });

  it('光标不在该节点时，只要配对完整就转换', () => {
    expect(findPendingPair('`code`', null, TRANSFORMERS)).toMatchObject({ tagLength: 1 });
  });
});
