/** XMLHttpRequest giả cho test tải ảnh: ghi lại request, test tự gọi progress / respond. */
export class FakeXhr {
  static all: FakeXhr[] = [];
  method = "";
  url = "";
  withCredentials = false;
  timeout = 0;
  headers: Record<string, string> = {};
  status = 0;
  responseText = "";
  body: FormData | null = null;
  aborted = false;
  upload: { onprogress: ((e: ProgressEvent) => void) | null } = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  ontimeout: (() => void) | null = null;

  constructor() {
    FakeXhr.all.push(this);
  }
  open(method: string, url: string) {
    this.method = method;
    this.url = url;
  }
  setRequestHeader(name: string, value: string) {
    this.headers[name] = value;
  }
  send(body: FormData) {
    this.body = body;
  }
  abort() {
    this.aborted = true;
  }
  progress(loaded: number, total: number) {
    this.upload.onprogress?.({ lengthComputable: true, loaded, total } as ProgressEvent);
  }
  respond(status: number, body: unknown) {
    this.status = status;
    this.responseText = JSON.stringify(body);
    this.onload?.();
  }

  /** Xoá danh sách request đã tạo và trả hàm tạo XHR giả để truyền vào hook / hàng đợi. */
  static factory(): () => XMLHttpRequest {
    FakeXhr.all = [];
    return () => new FakeXhr() as unknown as XMLHttpRequest;
  }
}
