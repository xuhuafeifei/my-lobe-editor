import { getOpenTagStartIndex, isEqualSubString } from './index';

/** 自动配对覆盖的标记：行内代码、斜体、加粗 */
export type InlinePairMarker = '`' | '*';

export const INLINE_PAIR_MARKERS: ReadonlyArray<InlinePairMarker> = ['`', '*'];

export type MarkerPlan =
  /** 在光标处插入 text，随后把光标移到 caret */
  | { caret: number; text: string; type: 'wrap' }
  /** 光标右侧已有闭合标记：光标跳到 caret，随后由 text-format 定型 */
  | { caret: number; type: 'typeover' };

export interface CompletePair {
  /** 闭合标记起始下标 */
  closeStart: number;
  /** 闭合标记最后一个字符的下标 */
  closeEnd: number;
  /** 单侧标记长度，用于回推光标 */
  tagLength: number;
}

/** 紧跟在字母/数字后不配对，保住 `2*3` 这类纯文本意图 */
const WORD_CHAR = /[\dA-Za-z]/;

/** 行首只由这些字符组成时属于块级标记场景，自动配对必须让位 */
const BLOCK_MARKER_LINE = /^[\s`*_~+#>-]*$/;

function runLength(text: string, from: number, step: 1 | -1, marker: string): number {
  let n = 0;
  let i = from;
  while (i >= 0 && i < text.length && text[i] === marker) {
    n++;
    i += step;
  }
  return n;
}

/**
 * 光标前未闭合的同款开标记长度（0 表示没有）。
 * 反引号单数即未闭合；星号成组计，1 个斜体、2 个加粗。
 */
export function getOpenPairLength(
  text: string,
  offset: number,
  marker: InlinePairMarker,
): number {
  const head = text.slice(0, offset);

  if (marker === '`') {
    return head.split('`').length % 2 === 0 ? 1 : 0;
  }

  let italic = 0;
  let bold = 0;
  for (let i = 0; i < head.length; ) {
    if (head[i] !== '*') {
      i++;
      continue;
    }
    let j = i;
    while (j < head.length && head[j] === '*') j++;
    if (j - i === 2) bold ^= 1;
    else italic ^= 1;
    i = j;
  }

  if (italic === 1) return 1;
  if (bold === 1) return 2;
  return 0;
}

/**
 * 决定标记键被按下时怎么处理（此刻字符尚未写入文本）。
 *
 * @param text 当前文本节点内容
 * @param offset 光标在节点内的位置
 * @returns `null` 表示按普通字符输入
 */
export function resolveMarkerAction(
  text: string,
  offset: number,
  marker: InlinePairMarker,
): MarkerPlan | null {
  const before = runLength(text, offset - 1, -1, marker);
  const after = runLength(text, offset, 1, marker);
  const linePrefix = text.slice(text.lastIndexOf('\n', offset - 1) + 1, offset);
  const atBlockLineStart = BLOCK_MARKER_LINE.test(linePrefix);

  // 行首反引号：前两个用于行内代码，第三个起让位给 ``` 围栏
  if (atBlockLineStart && marker === '`') {
    if (before >= 2) return null;
    if (after > 0) return { caret: offset + after, type: 'typeover' };
    return { caret: offset + 1, text: '``', type: 'wrap' };
  }

  // 行首星号：第一个让位给 `* ` 列表（`***` 可用 `---` 代替），
  // 第二个补成加粗对 `**|**`
  if (atBlockLineStart && marker === '*') {
    if (before !== 1) return null;
    return { caret: offset + 1, text: '***', type: 'wrap' };
  }

  // `*|*` 再敲一个 `*` → `**|**`（斜体对升级成加粗对）
  if (marker === '*' && before === 1 && after === 1) {
    return { caret: offset + 1, text: '**', type: 'wrap' };
  }

  // 光标右侧已有闭合标记：跳过去，由 text-format 定型
  if (after > 0) {
    return { caret: offset + after, type: 'typeover' };
  }

  // 前面已有未闭合开标记：本次就是闭合符，交给既有 text-format 转换
  if (getOpenPairLength(text, offset, marker) > 0) return null;

  // 紧跟在字母/数字后不配对
  const prevChar = text[offset - 1];
  if (prevChar && (WORD_CHAR.test(prevChar) || prevChar === '\\')) return null;

  return { caret: offset + 1, text: marker + marker, type: 'wrap' };
}

/**
 * 找出「内容非空、且光标已离开」的最靠右行内标记。
 *
 * 「先输结构、后输内容」的收尾：结构先敲完（`` `|` `` / `**|**`），
 * 内容填进去后光标一旦离开配对，就把整段转成真正的行内格式。
 * 空内容（`` `` `` / `****`）不算，方便继续往下敲。
 *
 * @param caret 光标在本文本节点内的 offset；`null` 表示光标已不在该节点
 */
export function findPendingPair(
  text: string,
  caret: number | null,
  transformersByTrigger: Readonly<Record<string, ReadonlyArray<{ tag: string }>>>,
): CompletePair | null {
  for (let closeEnd = text.length - 1; closeEnd >= 0; closeEnd--) {
    // 光标还停在配对内：用户在继续输入，不转换
    if (caret !== null && caret <= closeEnd) continue;

    const matchers = transformersByTrigger[text[closeEnd]];
    if (!matchers) continue;

    for (const { tag } of matchers) {
      const tagLength = tag.length;
      const closeStart = closeEnd - tagLength + 1;

      // 前面还留得下开标签
      if (closeStart < tagLength) continue;
      if (!isEqualSubString(text, closeStart, tag, 0, tagLength)) continue;

      const openStart = getOpenTagStartIndex(text, closeStart, tag);
      if (openStart < 0) continue;

      // 空内容不算完整配对
      if (openStart + tagLength >= closeStart) continue;

      return { closeEnd, closeStart, tagLength };
    }
  }

  return null;
}
