"use client";

import Image from "next/image";
import { useState } from "react";
import { avatarColor, initialOf } from "@/lib/avatar";
import { isAllowedMediaUrl } from "@/lib/media-config";
import { cn } from "@/lib/utils";

// Avatar dùng chung (header, menu, hồ sơ). Kích thước cố định theo prop nên đổi giữa chữ cái và ảnh
// không làm xê dịch bố cục (CLS 0). Ảnh lỗi hoặc URL không thuộc cloud của dự án → chữ cái đầu.

export type AvatarSize = 32 | 96 | 128;

const SIZE_CLASS: Record<AvatarSize, string> = {
  32: "size-8 text-sm",
  96: "size-24 text-4xl",
  128: "size-32 text-5xl",
};

type UserAvatarProps = {
  user: { id: number; name: string; avatarUrl: string | null };
  size: AvatarSize;
  className?: string;
};

export function UserAvatar({ user, size, className }: UserAvatarProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const url = user.avatarUrl;
  const showImage = url !== null && url !== failedUrl && isAllowedMediaUrl(url);
  return (
    <span
      data-slot="user-avatar"
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-semibold text-white select-none",
        SIZE_CLASS[size],
        className,
      )}
      style={{ backgroundColor: avatarColor(user.id) }}
    >
      {showImage ? (
        <Image
          src={url}
          alt={`Ảnh đại diện của ${user.name}`}
          fill
          sizes={`${size}px`}
          className="object-cover"
          onError={() => setFailedUrl(url)}
        />
      ) : (
        <span aria-hidden="true">{initialOf(user.name)}</span>
      )}
    </span>
  );
}
