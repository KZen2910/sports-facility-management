"use client";

import type { MenuEntry } from "../answers/types";

type Props = {
  menu: readonly MenuEntry[];
  /** Dòng gợi ý phía trên menu (sau mỗi câu trả lời); không truyền thì chỉ có menu. */
  prompt?: string;
  onChoose: (entry: MenuEntry) => void;
};

/** Menu câu hỏi soạn sẵn theo vai trò: nút bo tròn cao 36px, viền border. */
export function QuickReplies({ menu, prompt, onChoose }: Props) {
  return (
    <div className="mt-3">
      {prompt ? <p className="mb-2 text-sm text-muted-foreground">{prompt}</p> : null}
      <ul className="flex flex-wrap gap-2" aria-label="Câu hỏi gợi ý">
        {menu.map((entry) => (
          <li key={entry.intentId}>
            <button
              type="button"
              onClick={() => onChoose(entry)}
              className="focus-ring inline-flex h-9 items-center rounded-full border bg-background px-3.5 text-sm font-medium text-foreground hover:bg-muted"
            >
              {entry.label}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
