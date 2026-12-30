# 方向键折叠选区 / 列表箭头被拦截

> **tags**: \[bugfix, selection, keyboard, lexical]
> **date**: 2026-12-30

## 现象

用户反馈「光标放在第一行，鼠标点击末尾」时选择手感异常。用独立浏览器 harness（源码打包 demo，隐藏 sticky toolbar）实测单击、拖选、Shift-click 暂时未能复现这个唯一现象；但 review `registerRichKeydown` 的箭头命令时确认了几个同链路的选区 bug：

- 光标在段末按 `Shift+ArrowDown`：选区立即折叠，落到下一段段首（本应 anchor 留在原处、focus 向下扩展）。
- 光标在段首按 `Shift+ArrowUp`：同上。
- 已有非折叠选区时按 `ArrowDown` / `ArrowUp` / `ArrowRight`：自定义逻辑只看 `selection.focus` 就 `selectStart/End`，直接丢 anchor。
- 列表内按上下键被自定义跨块逻辑抢走，干扰列表自身的上下移动 / 缩进。
- `resolveElement` 直接 `getChildAtIndex(offset - 1)`，边界会越界。

## 根因

`src/plugins/common/plugin/register.ts` 的 `registerRichKeydown` 用 `COMMAND_PRIORITY_EDITOR` 注册了 ArrowUp / ArrowDown 自定义命令。`$isRangeSelection` 分支里只有 decorator 分支判断了 `!event.shiftKey`；后续 `possibleNode?.selectEnd()/selectStart()` 仍会执行，而且没有 `selection.isCollapsed()` 的前置检查：

1. Shift + 方向键把「扩展选区」变成「移动折叠光标」；
2. 非折叠选区只按 `selection.focus` 单点处理，anchor 被丢弃；
3. 没有像上游一样在列表中 `return false`，截走了 Lexical 列表的箭头命令。

另外 `resolveElement` 用 `block.getChildAtIndex(isBackward ? offset - 1 : offset)` 时未做下标边界检查。

## 方案

- `registerRichKeydown` 的 ArrowUp / ArrowDown / ArrowRight 的 range 分支前增加守卫：`!selection.isCollapsed() || event.shiftKey` 或 `$isSelectionInList(selection)` → `return false`，交回 Lexical / 浏览器原生处理。
- 补 `$isSelectionInList`（`$closest` + `$isListNode` / `$isListItemNode`），对齐上游的列表箭头修复。
- quote 专属 ArrowDown 的 collapsed 分支也补 `shiftKey` 判断；`resolveElement` 增加 `0 <= childIndex < childrenSize` 检查，越界返回 `null`。
- 新增回归测试 `arrow-selection.test.ts`：Shift + 上下、非折叠 ArrowDown 必须不被 command 消费；折叠光标 ArrowDown 仍返回 true。

## 涉及文件

| 路径 | 符号 | 说明 |
|------|------|------|
| `src/plugins/common/plugin/register.ts` | `registerRichKeydown` | shift / 非折叠选区让回浏览器；列表内不再劫持箭头 |
| `src/plugins/common/plugin/register.ts` | `$isSelectionInList` | 判断焦点是否在列表里 |
| `src/plugins/common/plugin/register.ts` | `resolveElement` | childIndex 边界守卫 |
| `src/plugins/common/plugin/__tests__/arrow-selection.test.ts` | — | 4 条回归测试 |

## 验证

- 真实浏览器：第 1 行段末 `Shift+ArrowDown`，修前 collapsed 到第 2 段段首；修后 anchor 仍在第 1 行段末、focus 到第 2 段，选区保留。
- `pnpm vitest run src/plugins/common/plugin`：7 个文件、24 个测试全过（含新增 4 个）。
- `pnpm type-check`：改动文件无新增错误（仓库既有基线错误无关）。

## 可复用模式

- 自定义 Lexical 箭头命令若接管了光标移动：先判断 `!selection.isCollapsed() || event.shiftKey`，让原生选区扩展生效；不要只拿 `selection.focus` 去 `selectStart/End`。
- 列表里的箭头先交回 Lexical；`$isSelectionInList` 可以直接复用。
- 从 point offset 算 child index 时，始终做上下界检查再 `getChildAtIndex`。
