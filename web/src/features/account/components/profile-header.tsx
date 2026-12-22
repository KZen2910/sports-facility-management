import Image from "next/image";
import { CourtLines } from "@/components/court-lines";
import { SeasonInline } from "@/components/theme/season-inline";
import { UserAvatar } from "@/components/user-avatar";
import type { CurrentUser } from "@/features/auth/types";
import { isAllowedMediaUrl } from "@/lib/media-config";
import "./profile-header-tet.css";
import { PROFILE_COVER_PAIR } from "@/lib/tet-couplets";

// Đầu trang hồ sơ (account-tabs 4.2): dải bìa 3:1 (vạch sân khi chưa có ảnh), avatar chồng mép dưới,
// tên và email. KHÔNG hiện vai trò (BR-03). Tên không phải h1: h1 thuộc từng tab.
// Móc chủ đề (tet-theme PR3, AC-07.5): `data-season-frame` + `data-profile-kind` chỉ là thuộc tính; riêng
// ảnh bìa của Nhân viên / Quản lý có thêm chỗ chèn câu đối (SeasonInline, rỗng và aria-hidden ngoài mùa).

export function ProfileHeader({ user }: { user: CurrentUser }) {
  const kind = user.role === "CUSTOMER" ? "customer" : "staff";
  const cover = user.coverUrl && isAllowedMediaUrl(user.coverUrl) ? user.coverUrl : null;
  return (
    <header className="flex flex-col">
      <div
        data-season-frame="profile-cover"
        data-profile-kind={kind}
        data-has-cover={cover ? "" : undefined}
        className="relative aspect-[3/1] w-full overflow-hidden rounded-xl bg-turf"
      >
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
        {kind === "staff" && <SeasonInline kind="couplet" pair={PROFILE_COVER_PAIR} />}
      </div>
      <div className="-mt-10 flex items-end gap-4 px-4 sm:-mt-14 sm:px-6">
        {/* Khung riêng cho avatar: UserAvatar có overflow-hidden nên viền hoa phải nằm ở phần tử bao ngoài */}
        <span data-season-frame="profile-avatar" className="relative inline-flex shrink-0">
          <UserAvatar
            user={user}
            size={96}
            className="ring-4 ring-background sm:size-32 sm:text-5xl"
          />
        </span>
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
