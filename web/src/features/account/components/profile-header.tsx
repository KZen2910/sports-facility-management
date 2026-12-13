import Image from "next/image";
import { CourtLines } from "@/components/court-lines";
import { UserAvatar } from "@/components/user-avatar";
import type { CurrentUser } from "@/features/auth/types";
import { isAllowedMediaUrl } from "@/lib/media-config";

// Đầu trang hồ sơ (account-tabs 4.2): dải bìa 3:1 (vạch sân khi chưa có ảnh), avatar chồng mép dưới,
// tên và email. KHÔNG hiện vai trò (BR-03). Tên không phải h1: h1 thuộc từng tab.

export function ProfileHeader({ user }: { user: CurrentUser }) {
  const cover = user.coverUrl && isAllowedMediaUrl(user.coverUrl) ? user.coverUrl : null;
  return (
    <header className="flex flex-col">
      <div className="relative aspect-[3/1] w-full overflow-hidden rounded-xl bg-turf">
        {cover ? (
          <Image
            src={cover}
            alt={`Ảnh bìa của ${user.name}`}
            fill
            priority
            sizes="(min-width: 1024px) 1024px, 100vw"
            className="object-cover"
          />
        ) : (
          <CourtLines className="size-full text-chalk/35" />
        )}
      </div>
      <div className="-mt-10 flex items-end gap-4 px-4 sm:-mt-14 sm:px-6">
        <UserAvatar
          user={user}
          size={96}
          className="ring-4 ring-background sm:size-32 sm:text-5xl"
        />
        <div className="min-w-0 pb-1">
          <p className="truncate font-heading text-2xl leading-tight font-bold sm:text-3xl">
            {user.name}
          </p>
          <p className="truncate text-sm text-muted-foreground">{user.email}</p>
        </div>
      </div>
    </header>
  );
}
