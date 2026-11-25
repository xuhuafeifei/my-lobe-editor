# 行内标记「先输结构再填内容」自动定型

> **tags**: \[bugfix, markdown, inline-format, lexical]
> **date**: 2026-11-25

## 现象

在编辑器里先把行内标记两侧敲完、再往中间填内容，永远不会变成对应的格式节点：

1. 输入 `` `2` ``、`*2*`、`**2**` 后停在那里，是字面量文本，不会变成行内代码 / 斜体 / 加粗。
2. 只有「先敲内容，最后补闭合符」这条路径才生效。

用户期望：**结构可以先敲完，再填内容**。

## 根因

三层原因叠加：

| # | 原因 | 位置 |
|---|------|------|
| 1 | 只存在「输入闭合符」一条触发路径：`$runTextFormatTransformers` 以「刚键入的字符」为闭合符，往前找开标签。填内容时最后键入的是内容字符，进不到 matcher | `src/plugins/markdown/service/transformers.ts` `$runTextFormatTransformers` |
| 2 | update listener 只处理「本次新增 1 个字符」的情形（`anchorOffset > prev + 1` 直接 return），结构完整时不会再触发 | `src/plugins/markdown/plugin/index.ts` `onInit` |
| 3 | 空内容配对被显式跳过（`` `` `` / `****` 不转换），这条本身是对的，但缺少「内容填进来之后」的复查 | `src/plugins/markdown/service/transformers.ts` |

## 方案

新增 `registerInlinePairing`，在 update listener 里做「事后复查」，**不干预按键**：

- 每次更新后，取当前光标所在 TextNode
- 用 `findCompletePair` 找「内容非空的最靠右完整配对」
- 命中就调用既有 `$runTextFormatTransformers` 定型，转换结果与手敲闭合符完全一致

关键取舍：**不做自动配对（auto-pair）**。第一版曾尝试「敲一个 `` ` `` 自动补成 `` `|` ``」，结果与原生输入叠加，用户敲两下会得到四个反引号 —— 已废弃。

## 涉及文件

| 路径 | 符号 | 说明 |
|------|------|------|
| `src/plugins/markdown/utils/inline-pair.ts` | `findCompletePair` | 纯函数：找内容非空的完整配对（`` `x` `` / `*x*` / `**x**`） |
| `src/plugins/markdown/plugin/inline-pair.ts` | `registerInlinePairing` | update listener 接线；跳过历史/协同/IME/代码上下文 |
| `src/plugins/markdown/plugin/index.ts` | `MarkdownPlugin.onInit` | 注册入口 |
| `src/plugins/markdown/plugin/__tests__/inline-pair-repro.test.ts` | — | 真实编辑器链路测试 |

## 踩过的坑（重要）

1. **transformers 快照**：不能在 `MarkdownPlugin.onInit` 时把 `textFormatTransformersByTrigger` 存成快照 —— CodePlugin 的 `` ` `` 是之后才注册的，快照里只有 `*` `_` `~`，导致行内代码永远不转换。必须**惰性读取**。
2. **`node.getTextContent()` 必须在 `read` 上下文内**：在 update listener 里用 `editorState._nodeMap.get(key)` 拿到节点后直接 `getTextContent()` 会抛 `Unable to find an active editor state`，整条收尾链路静默失效。
3. **`insertText` 会切分/替换节点**：插入后要重新取 `$getSelection().anchor.key`，不能复用插入前的 key。

## 验证

| 场景 | 期望 |
|------|------|
| 敲 `*` `*` `*` `*` | 保持字面量 `****`，不被提前吃掉 |
| `****` 光标移到中间敲 `2` | 变加粗 |
| ` `` ` 中间敲 `2` | 变行内代码 |
| `**` 中间敲 `2` | 变斜体 |
| 空配对 ` `` ` / `****` | 不转换，可继续填 |
| 代码块 / 行内代码体内 | 不参与 |

`npx vitest run src/plugins/markdown src/plugins/code` → 31 passed

## 可复用模式

- **「事后复查」优于「按键拦截」**：要增强 Markdown 输入体验时，优先在 update listener 里基于已完成状态判断，而不是在 `KEY_DOWN_COMMAND` 里改写入行为。后者极易与原生输入、IME、其他插件叠加出重复字符。
- **服务注册表要惰性读**：插件间注册顺序不保证，任何跨插件的注册表（transformers / writers / readers）都应在使用时取，不要在 `onInit` 缓存。
