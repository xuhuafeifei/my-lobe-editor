import { $createListItemNode, $isListItemNode } from '@lexical/list';
import {
  $createParagraphNode,
  $getNodeByKey,
  $getSelection,
  $isRangeSelection,
  COMMAND_PRIORITY_CRITICAL,
  KEY_DOWN_COMMAND,
  LexicalEditor,
} from 'lexical';

import { KernelPlugin } from '@/editor-kernel/plugin';
// 只引 service 模块本身，避免把 block 的 React 半边（@lobehub/ui）拖进核心插件
import {
  IBlockMenuService,
  type IBlockMenuRenderContext,
} from '@/plugins/block/service/i-block-menu-service';
import type { IEditorKernel, IEditorPlugin, IEditorPluginConstructor } from '@/types';

import {
  ISlashOption,
  ISlashService,
  SlashOptions,
  SlashService,
} from '../service/i-slash-service';
import { getQueryTextForSearch, tryToPositionRange } from '../utils/utils';

export interface ITriggerContext {
  getRect: () => DOMRect;
  items:
    | Array<ISlashOption>
    | ((
        search: {
          leadOffset: number;
          matchingString: string;
          replaceableString: string;
        } | null,
      ) => Promise<Array<ISlashOption>>);
  lastIndex: number;
  match?: {
    leadOffset: number;
    matchingString: string;
    replaceableString: string;
  } | null;
  trigger: SlashOptions['trigger'];
}

export interface SlashPluginOptions {
  slashOptions?: SlashOptions[];
  triggerClose: () => void;
  triggerOpen: (ctx: ITriggerContext) => void;
}

export const SlashPlugin: IEditorPluginConstructor<SlashPluginOptions> = class
  extends KernelPlugin
  implements IEditorPlugin<SlashPluginOptions>
{
  static readonly pluginName = 'SlashPlugin';

  private service: SlashService | null = null;
  private currentSlashTrigger: string | null = null;
  private currentSlashTriggerIndex = -1;
  private suppressOpen = false;
  /**
   * 通过块手柄的 + 按钮程序化打开的菜单。
   * 此时没有 "/" 文本可搜，update listener 不该把它关掉，等用户下一次敲键再恢复正常判断。
   */
  private manualOpen = false;

  private kernel: IEditorKernel;

  constructor(
    kernel: IEditorKernel,
    public config?: SlashPluginOptions,
  ) {
    super();
    this.kernel = kernel;
    this.service = new SlashService(kernel);
    kernel.registerService(ISlashService, this.service);
    if (config?.slashOptions) {
      config.slashOptions.forEach((option) => {
        this.service?.registerSlash(option);
      });
    }
  }

  private triggerClose() {
    this.config?.triggerClose?.();
    this.currentSlashTrigger = null;
    this.currentSlashTriggerIndex = -1;
    // After an explicit close, suppress reopening until next typing input
    this.suppressOpen = true;
  }

  /**
   * + 按钮：在当前块后插入一个空块，并把 slash 菜单挂在它下面。
   * 对齐上游行为 —— 列表项后接列表项，其余接段落。
   */
  private addBlockAfter(context: IBlockMenuRenderContext): void {
    const lexicalEditor = context.editor.getLexicalEditor();
    if (!lexicalEditor) return;

    let newKey: string | null = null;
    lexicalEditor.update(() => {
      const target = $getNodeByKey(context.blockId);
      if (!target) return;
      const next = $isListItemNode(target) ? $createListItemNode() : $createParagraphNode();
      target.insertAfter(next);
      next.selectStart();
      newKey = next.getKey();
    });

    const options = this.service?.getSlashOptions('/');
    if (!options) return;

    const element = newKey ? lexicalEditor.getElementByKey(newKey) : null;
    const fallback = context.blockElement.getBoundingClientRect();
    const rect = element ? element.getBoundingClientRect() : fallback;

    this.manualOpen = true;
    this.config?.triggerOpen({
      getRect: () => rect,
      items: options.items,
      lastIndex: 0,
      match: null,
      trigger: options.trigger,
    });
  }

  onInit(editor: LexicalEditor): void {
    // + 按钮：block 插件提供菜单服务，这里把按钮注册进去（与上游 slash 的做法一致）
    const blockMenuService = this.kernel.requireService(IBlockMenuService);
    if (blockMenuService) {
      this.register(
        blockMenuService.registerActionButton({
          icon: 'plus',
          key: 'slash-add-block',
          order: 1,
          title: () => this.kernel.t('slash.addBlock'),
          onClick: (context: IBlockMenuRenderContext) => this.addBlockAfter(context),
        }),
      );
    }

    // Reset suppression on typing-related key presses
    this.register(
      editor.registerCommand<KeyboardEvent>(
        KEY_DOWN_COMMAND,
        (event) => {
          if (event.isComposing) return false;
          const key = event.key;
          // Any character input or deletion should re-enable opening
          if (key.length === 1 || key === 'Backspace' || key === 'Delete') {
            this.suppressOpen = false;
            this.manualOpen = false;
          }
          return false;
        },
        COMMAND_PRIORITY_CRITICAL,
      ),
    );

    this.register(
      editor.registerUpdateListener(() => {
        editor.getEditorState().read(() => {
          if (!editor.isEditable()) {
            // Trigger close
            this.triggerClose();
            return;
          }

          const isComposing = editor.isComposing();
          if (isComposing) {
            // Currently typing, do not handle
            return;
          }

          // 由 + 按钮打开的菜单：没有 "/" 查询文本，不能被这里的关闭逻辑误杀
          if (this.manualOpen) {
            return;
          }
          const editorWindow = editor._window || window;
          // Skip on server side
          if (editorWindow === undefined || !editorWindow.document) {
            return;
          }
          const range = editorWindow.document.createRange();
          const selection = $getSelection();
          const text = getQueryTextForSearch(editor);

          if (
            !$isRangeSelection(selection) ||
            !selection.isCollapsed() ||
            // Do not trigger inside code
            selection.hasFormat('code') ||
            text === null ||
            range === null ||
            (this.currentSlashTrigger === null && text.length > 1 && text.at(-2) !== ' ')
          ) {
            this.triggerClose();
            return;
          }

          // If we previously suppressed opening, do not reopen until user types
          if (this.currentSlashTrigger === null && this.suppressOpen) {
            this.triggerClose();
            return;
          }

          let triggerText = this.currentSlashTrigger;
          if (triggerText === null) {
            triggerText = text.slice(-1);
            this.currentSlashTriggerIndex = text.length - 1;
          }
          const lastIndex = text.lastIndexOf(triggerText);
          if (lastIndex < this.currentSlashTriggerIndex) {
            this.triggerClose();
            return;
          }
          const slashOptions = this.service?.getSlashOptions(triggerText);
          const maxLength = slashOptions?.maxLength || 75;

          // Exceeds maximum length
          if (text.length - lastIndex > maxLength || !slashOptions) {
            this.triggerClose();
            return;
          }

          const triggerFn = this.service?.getSlashTriggerFn(triggerText);
          const fuse = this.service?.getSlashFuse(triggerText);
          const isRangePositioned = tryToPositionRange(
            this.currentSlashTriggerIndex,
            range,
            editorWindow,
          );
          const match = triggerFn?.(text.slice(this.currentSlashTriggerIndex));

          // Check if there's a space in the current search text that should close the menu
          const searchText = text.slice(this.currentSlashTriggerIndex);
          const hasSpaceAfterTrigger = searchText.includes(' ') && !slashOptions?.allowWhitespace;

          if (hasSpaceAfterTrigger) {
            this.triggerClose();
            return;
          }

          const finalItems =
            fuse && match && match.matchingString.length > 0
              ? fuse.search(match.matchingString).map((result) => result.item)
              : slashOptions.items;
          if (isRangePositioned !== null && finalItems.length > 0) {
            this.currentSlashTrigger = triggerText;
            this.config?.triggerOpen({
              getRect: () => range.getBoundingClientRect(),
              items: finalItems,
              lastIndex,
              match,
              trigger: slashOptions.trigger,
            });
            return;
          }
          this.triggerClose();
        });
      }),
    );
  }

  destroy(): void {
    super.destroy();
  }
};
