"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Camera, ImageOff, Loader2, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "@/lib/toast";
import { ConfirmDialog } from "@/components/feedback/confirm-dialog";
import { CourtLines } from "@/components/court-lines";
import { UserAvatar } from "@/components/user-avatar";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { CurrentUser } from "@/features/auth/types";
import { ME_QUERY_KEY, fetchMe } from "@/features/auth/hooks";
import { isApiError } from "@/lib/api";
import { profileMediaErrorMessage, type ProfileImageKind } from "@/lib/error-messages";
import { isAllowedMediaUrl } from "@/lib/media-config";
import { TOUCH_TARGET } from "@/lib/touch";
import { accountLoginUrl } from "../login-url";
import { useProfileMediaStatus, useRemoveProfileImage } from "../media-api";
import { useProfileImage } from "./use-profile-image";

// Hai ô ảnh của tab Thông tin cá nhân (account-tabs 4.2, US-03, US-04): ảnh đại diện (mọi vai trò) và
// ảnh bìa (ADMIN / STAFF). Tải xong là áp dụng ngay; gỡ có hộp xác nhận. Khoá khi chưa bật / tài khoản demo.

const ACCEPT = "image/jpeg,image/png,image/webp";

const COPY: Record<
  ProfileImageKind,
  { title: string; hint: string; pick: string; change: string; remove: string; removeAsk: string }
> = {
  avatar: {
    title: "Ảnh đại diện",
    hint: "JPG, PNG hoặc WebP, tối đa 5 MB, tối thiểu 256×256 px. Ảnh được cắt vuông ở giữa.",
    pick: "Tải ảnh lên",
    change: "Đổi ảnh đại diện",
    remove: "Xoá ảnh đại diện",
    removeAsk: "Xoá ảnh đại diện?",
  },
  cover: {
    title: "Ảnh bìa",
    hint: "JPG, PNG hoặc WebP, tối đa 5 MB, tối thiểu 1200×400 px. Ảnh được cắt khổ ngang 3:1 ở giữa.",
    pick: "Tải ảnh bìa lên",
    change: "Đổi ảnh bìa",
    remove: "Xoá ảnh bìa",
    removeAsk: "Xoá ảnh bìa?",
  },
};

const LOCK_TEXT = {
  DISABLED: "Chức năng tải ảnh chưa được bật",
  DEMO_READONLY: "Tài khoản demo chỉ xem",
} as const;

function ImageField({ kind, user: serverUser }: { kind: ProfileImageKind; user: CurrentUser }) {
  const router = useRouter();
  // `serverUser` chỉ là giá trị lúc server vẽ trang; sau khi tải / gỡ ảnh, ["me"] mới là nguồn thật
  // (nếu không, nút vẫn là "Tải ảnh lên" dù ảnh đã áp dụng). staleTime vô hạn: không gọi API thêm.
  const { data: me } = useQuery({
    queryKey: ME_QUERY_KEY,
    queryFn: fetchMe,
    initialData: serverUser,
    staleTime: Infinity,
  });
  const user = me ?? serverUser;
  const copy = COPY[kind];
  const status = useProfileMediaStatus();
  const remove = useRemoveProfileImage(kind);
  const [confirming, setConfirming] = useState(false);
  const [notice, setNotice] = useState("");

  const goLoginOnExpired = (code: string) => {
    if (code === "UNAUTHORIZED" || code === "SESSION_EXPIRED") {
      router.push(accountLoginUrl("/account/profile"));
    }
  };
  const upload = useProfileImage(kind, (code) => {
    goLoginOnExpired(code);
    setNotice("");
  });

  const current = kind === "avatar" ? user.avatarUrl : user.coverUrl;
  const hasImage = current !== null;
  const uploading = upload.state.status === "uploading";
  const preview = upload.state.status === "uploading" ? upload.state.previewUrl : null;
  const readonly = status.data?.readonly === true;
  const lock = readonly
    ? "DEMO_READONLY"
    : status.data && !status.data.uploadEnabled
      ? status.data.reason
      : null;
  const ready = status.data?.uploadEnabled === true && !readonly;

  const onPick = (file: File | undefined) => {
    if (!file) return;
    setNotice("");
    upload.start(file);
  };

  const onRemove = () => {
    remove.mutate(undefined, {
      onSuccess: () => {
        setConfirming(false);
        setNotice(`${copy.title} đã được gỡ`);
        toast.success("Đã gỡ ảnh");
      },
      onError: (error) => {
        const code = isApiError(error) ? error.code : undefined;
        setConfirming(false);
        if (code) goLoginOnExpired(code);
        toast.error(profileMediaErrorMessage(code, kind));
      },
    });
  };

  const labelId = `profile-${kind}-label`;
  const hintId = `profile-${kind}-hint`;

  return (
    <section aria-labelledby={labelId} className="flex flex-col gap-3">
      <h3 id={labelId} className="text-sm font-medium">
        {copy.title}
      </h3>
      <div className={kind === "avatar" ? "flex items-center gap-4" : "flex flex-col gap-3"}>
        {kind === "avatar" ? (
          <AvatarPreview user={user} preview={preview} />
        ) : (
          <CoverPreview url={current} preview={preview} name={user.name} />
        )}
        <div className="flex min-w-0 flex-col gap-2">
          {status.isPending && <Skeleton className="h-11 w-40 lg:h-9" />}
          {status.isError && (
            <div role="alert" className="flex flex-col items-start gap-2 text-sm">
              <p className="text-destructive">Không kiểm tra được chức năng tải ảnh</p>
              <Button
                type="button"
                variant="outline"
                className={TOUCH_TARGET}
                onClick={() => void status.refetch()}
              >
                <RotateCcw aria-hidden="true" />
                Thử lại
              </Button>
            </div>
          )}
          {lock && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
              <ImageOff className="size-4 shrink-0" aria-hidden="true" />
              {LOCK_TEXT[lock]}
            </p>
          )}
          {ready && (
            <ImageActions
              copy={copy}
              hasImage={hasImage}
              uploading={uploading}
              hintId={hintId}
              onPick={onPick}
              onRemove={() => setConfirming(true)}
            />
          )}
          {upload.state.status === "uploading" && (
            <UploadProgress
              label={`Đang tải ${copy.title.toLowerCase()}`}
              progress={upload.state.progress}
              onCancel={upload.cancel}
            />
          )}
          {upload.state.status === "error" && (
            <p role="alert" className="text-sm text-destructive">
              {upload.state.message}
            </p>
          )}
          <p id={hintId} className="text-xs text-muted-foreground">
            {copy.hint}
          </p>
          <p className="sr-only" role="status" aria-live="polite">
            {notice}
          </p>
        </div>
      </div>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={copy.removeAsk}
        description="Ảnh sẽ được gỡ khỏi hồ sơ của bạn và không thể hoàn tác."
        confirmLabel="Xoá ảnh"
        destructive
        pending={remove.isPending}
        onConfirm={onRemove}
      />
    </section>
  );
}

type ImageCopy = (typeof COPY)[ProfileImageKind];

function ImageActions({
  copy,
  hasImage,
  uploading,
  hintId,
  onPick,
  onRemove,
}: {
  copy: ImageCopy;
  hasImage: boolean;
  uploading: boolean;
  hintId: string;
  onPick: (file: File | undefined) => void;
  onRemove: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <div className="flex flex-wrap items-center gap-2">
      {/* Input ẩn khỏi cây truy cập (nút bên dưới mở nó): chỉ một phần tử có tên này; aria-label giữ để E2E / test chọn file */}
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        aria-label={hasImage ? copy.change : copy.pick}
        disabled={uploading}
        onChange={(event) => {
          onPick(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
      <Button
        type="button"
        variant="outline"
        className={TOUCH_TARGET}
        disabled={uploading}
        aria-describedby={hintId}
        onClick={() => inputRef.current?.click()}
      >
        {uploading ? (
          <Loader2 className="animate-spin" aria-hidden="true" />
        ) : (
          <Camera aria-hidden="true" />
        )}
        {hasImage ? copy.change : copy.pick}
      </Button>
      {hasImage && !uploading && (
        <Button
          type="button"
          variant="ghost"
          className={`${TOUCH_TARGET} text-red-800 hover:text-red-800 dark:text-red-200 dark:hover:text-red-200`}
          aria-label={copy.remove}
          onClick={onRemove}
        >
          <Trash2 aria-hidden="true" />
          Xoá ảnh
        </Button>
      )}
    </div>
  );
}

function UploadProgress({
  label,
  progress,
  onCancel,
}: {
  label: string;
  progress: number;
  onCancel: () => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress}
        className="h-2 w-40 overflow-hidden rounded-full bg-muted"
      >
        <div className="h-full bg-primary transition-[width]" style={{ width: `${progress}%` }} />
      </div>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="min-h-11 lg:min-h-8"
        onClick={onCancel}
      >
        Huỷ
      </Button>
    </div>
  );
}

function AvatarPreview({ user, preview }: { user: CurrentUser; preview: string | null }) {
  if (!preview) return <UserAvatar user={user} size={96} />;
  return (
    <span className="relative inline-flex size-24 shrink-0 overflow-hidden rounded-full bg-muted">
      <Image src={preview} alt="Xem trước ảnh đại diện" fill unoptimized className="object-cover" />
    </span>
  );
}

function CoverPreview({
  url,
  preview,
  name,
}: {
  url: string | null;
  preview: string | null;
  name: string;
}) {
  const src = preview ?? (url && isAllowedMediaUrl(url) ? url : null);
  return (
    <div className="relative aspect-[3/1] w-full max-w-md overflow-hidden rounded-lg bg-turf">
      {src ? (
        <Image
          src={src}
          alt={preview ? "Xem trước ảnh bìa" : `Ảnh bìa của ${name}`}
          fill
          unoptimized={preview !== null}
          sizes="(min-width: 640px) 448px, 100vw"
          className="object-cover"
        />
      ) : (
        <CourtLines className="size-full text-chalk/35" />
      )}
    </div>
  );
}

export const AvatarField = ({ user }: { user: CurrentUser }) => (
  <ImageField kind="avatar" user={user} />
);
export const CoverField = ({ user }: { user: CurrentUser }) => (
  <ImageField kind="cover" user={user} />
);
