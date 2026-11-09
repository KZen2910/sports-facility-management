import { FormAlert } from "@/components/form/form-alert";

/** Lỗi từ máy chủ: một câu → khung báo lỗi; nhiều câu (details) → danh sách. */
export function ErrorList({ messages }: { messages: string[] }) {
  if (messages.length === 1) return <FormAlert message={messages[0] ?? ""} />;
  return (
    <div
      role="alert"
      className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
    >
      <ul className="list-disc space-y-1 pl-4">
        {messages.map((m) => (
          <li key={m}>{m}</li>
        ))}
      </ul>
    </div>
  );
}
