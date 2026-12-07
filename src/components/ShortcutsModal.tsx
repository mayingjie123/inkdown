import { Command } from 'lucide-react';
import { Modal } from './Modal';

const shortcuts = [
  ['加粗', '⌘', 'B'], ['斜体', '⌘', 'I'], ['删除线', '⇧ ⌘', 'X'],
  ['插入链接', '⌘', 'K'], ['新建文档', '⌘', 'N'], ['保存 / 导出', '⌘', 'S'],
  ['查找文档', '⇧ ⌘', 'F'], ['切换侧栏', '⌘', '\\'], ['切换编辑 / 预览', '⌘', 'E'],
  ['关闭对话框', '', 'Esc'],
];

interface ShortcutsModalProps {
  onClose: () => void;
}

export function ShortcutsModal({ onClose }: ShortcutsModalProps) {
  return (
    <Modal title="让写作更快一点" description="常用操作，无需离开键盘。Windows 下请将 ⌘ 替换为 Ctrl。" onClose={onClose} className="shortcuts-modal">
      <div className="shortcut-brand"><Command size={20} /><span>键盘快捷键</span></div>
      <div className="shortcut-grid">
        {shortcuts.map(([label, modifier, key]) => (
          <div className="shortcut-row" key={label}>
            <span>{label}</span>
            <span className="shortcut-keys">{modifier && <kbd>{modifier}</kbd>}<kbd>{key}</kbd></span>
          </div>
        ))}
      </div>
      <p className="shortcut-tip">小提示：在分栏模式下，编辑器与预览区会同步滚动。</p>
    </Modal>
  );
}
