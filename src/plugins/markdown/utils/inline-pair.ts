import { getOpenTagStartIndex, isEqualSubString } from './index';

export interface CompletePair {
  /** 闭合标记起始下标 */
  closeStart: number;
  /** 闭合标记最后一个字符的下标 */
  closeEnd: number;
  /** 内容起始下标 */
  contentStart: number;
  /** 内容结束下标（不含） */
  contentEnd: number;
  /** 单侧标记长度 */
  tagLength: number;
}

/**
 * 找出内容非空的最靠右行内标记（`` `x` `` / `*x*` / `**x**`）。
 *
 * 用于「先敲完结构再填内容」：用户先输入 `****`，把光标移到中间敲内容，
 * 一旦成为非空完整配对就转成真正的行内格式。
 *
 * 空内容（`` `` `` / `****`）不算，否则用户还没开始敲就被吃掉。
 */
export function findCompletePair(
  text: string,
  transformersByTrigger: Readonly<Record<string, ReadonlyArray<{ tag: string }>>>,
): CompletePair | null {
  for (let closeEnd = text.length - 1; closeEnd >= 0; closeEnd--) {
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

      const contentStart = openStart + tagLength;
      // 空内容不算
      if (contentStart >= closeStart) continue;

      return {
        closeEnd,
        closeStart,
        contentEnd: closeStart,
        contentStart,
        tagLength,
      };
    }
  }

  return null;
}
