# 插件地图

> 人读长文：[`../archive/plugin-system.md`](../archive/plugin-system.md) · [`../archive/plugins/`](../archive/plugins/)・Markdown 快捷转换 [`../archive/markdown-shortcut-transformation-system.md`](../archive/markdown-shortcut-transformation-system.md)

插件约定目录：`plugin/`（核心）・`react/` · `command/` · `node/` · `service/` · `index.ts`

### 核心插件

- **关键词**：`CommonPlugin` `MarkdownPlugin` `UploadPlugin`
- **定位**：
  | 路径 | 符号 | 行号（可选） |
  | -------------------------------------- | ---------------- | ------ |
  | `src/plugins/common/plugin/index.ts` | `CommonPlugin` | |
  | `src/plugins/markdown/plugin/index.ts` | `MarkdownPlugin` | |
  | `src/plugins/upload/plugin/index.ts` | `UploadPlugin` | |

### 行内标记自动定型（先输结构再填内容）

- **关键词**：`registerInlinePairing` `findCompletePair` `textFormatTransformersByTrigger` `$runTextFormatTransformers`
- **说明**：update listener 事后复查，内容非空的完整配对（`` `x` `` / `*x*` / `**x**`）自动转成行内格式。**不做 auto-pair**。
- **记录**：[`../bug-fixes/inline-marker-autoclose-2026-11-25.md`](../bug-fixes/inline-marker-autoclose-2026-11-25.md)
- **定位**：
  | 路径 | 符号 | 行号（可选） |
  | ------------------------------------------------- | ---------------------- | ------ |
  | `src/plugins/markdown/plugin/inline-pair.ts` | `registerInlinePairing` | |
  | `src/plugins/markdown/plugin/index.ts` | `MarkdownPlugin.onInit` | 注册点 |
  | `src/plugins/markdown/utils/inline-pair.ts` | `findCompletePair` | |
  | `src/plugins/markdown/service/transformers.ts` | `$runTextFormatTransformers` | 复用其定型 |

### Inline Diff（DiffHunk / Agent slot）

- **关键词**：`DiffPlugin` `DiffHunkNode` `DiffChromeNode` `APPLY_DIFF_OP_COMMAND` `ReactDiffPlugin` `acceptDiffOp` `hasPendingDiff` `overwriteAll` `flattenCanonicalState` `updateSlot` `computeLexicalDiffRows`
- **需求**：[`../requirements/inline-diff-slot-agent/`](../requirements/inline-diff-slot-agent/)
- **ADR**：[`../decisions/002-inline-diff-live-hunk-review-draft.md`](../decisions/002-inline-diff-live-hunk-review-draft.md)
- **定位**：
  | 路径 | 符号 | 行号（可选） |
  | ------------------------------------------------- | --------------------- | ------ |
  | `src/plugins/diff/plugin/index.ts` | `DiffPlugin` | |
  | `src/plugins/diff/node/DiffHunkNode.ts` | `DiffHunkNode` | |
  | `src/plugins/diff/node/DiffChromeNode.ts` | `DiffChromeNode` | |
  | `src/plugins/diff/command/index.ts` | `$applyOp` `$accept` `$reject` `hasPendingDiff` | |
  | `src/plugins/diff/api.ts` | `updateSlot` `insertAfterSlot` `removeSlot` `overwriteAll` `flattenCanonicalState` `assertCanPublish` | |
  | `src/plugins/diff/react/ReactDiffPlugin.tsx` | `ReactDiffPlugin` | |
  | `src/plugins/diff/react/components/DiffReviewBar.tsx` | `DiffReviewBar` | |
  | `src/renderer/diff/compute.ts` | `computeLexicalDiffRows` `nodesEqual` | |

### 内容插件

- **关键词**：`SlashPlugin` `MentionPlugin` `CodeblockPlugin` `ImagePlugin` `TablePlugin` `ListPlugin` `FilePlugin` `isAllowedUploadFile`
- **定位**：
  | 路径 | 符号 | 行号（可选） |
  | ------------------------------------------------- | --------------------- | ------ |
  | `src/plugins/slash/plugin/index.ts` | `SlashPlugin` | |
  | `src/plugins/mention/plugin/index.ts` | `MentionPlugin` | |
  | `src/plugins/codeblock/plugin/index.ts` | `CodeblockPlugin` | |
  | `src/plugins/codemirror-block/plugin/index.ts` | `CodemirrorPlugin` | |
  | `src/plugins/code/plugin/index.ts` | `CodePlugin` | |
  | `src/plugins/image/plugin/index.ts` | `ImagePlugin` | |
  | `src/plugins/table/plugin/index.ts` | `TablePlugin` | |
  | `src/plugins/list/plugin/index.ts` | `ListPlugin` | |
  | `src/plugins/file/plugin/index.ts` | `FilePlugin` | |
  | `src/plugins/file/utils/matchFile.ts` | `isAllowedUploadFile` | |
  | `src/plugins/file/react/components/ReactFile.tsx` | `ReactFile` | |
  | `src/plugins/link/plugin/index.ts` | `LinkPlugin` | |
  | `src/plugins/link-highlight/plugin/index.ts` | `LinkHighlightPlugin` | |
  | `src/plugins/hr/plugin/index.ts` | `HRPlugin` | |
  | `src/plugins/math/plugin/index.ts` | `MathPlugin` | |
  | `src/plugins/markmap/plugin/index.ts` | `MarkmapPlugin` | |
  | `src/plugins/meta2d/plugin/index.ts` | `Meta2dPlugin` | |
  | `src/plugins/inode/plugin/index.ts` | `INodePlugin` | |
  | `src/plugins/auto-complete/plugin/index.ts` | `AutoCompletePlugin` | |

### UI-only / 无 KernelPlugin 类

- **关键词**：`toolbar` `outline` `FloatMenu` `SlashMenu`
- **定位**：
  | 路径 | 符号 | 行号（可选） |
  | ------------------------------ | ------------------------------- | ------ |
  | `src/plugins/toolbar/index.ts` | toolbar React + command | |
  | `src/plugins/outline/index.ts` | `OutlinePanel` `OutlineToolbar` | |

### Headless 侧插件变体

- **关键词**：`HeadlessCodeblockPlugin` `HeadlessEditor`
- **定位**：
  | 路径 | 符号 | 行号（可选） |
  | -------------------------------- | ------------------------- | ------ |
  | `src/headless/index.ts` | `HeadlessEditor` | |
  | `src/headless/plugins/codeblock` | `HeadlessCodeblockPlugin` | |
