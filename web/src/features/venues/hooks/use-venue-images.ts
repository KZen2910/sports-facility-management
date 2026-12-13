"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { newUuid } from "@/lib/uuid";
import type { VenueImages } from "@/lib/venue-images";
import type { VenueImageInput } from "@/lib/validation/venues";
import {
  addFiles,
  addLibrary,
  fromImages,
  hasPending,
  isUploadItem,
  move,
  orderedItems,
  patchUpload,
  remove,
  reorder,
  setCover,
  toPayload,
  type ImageItem,
  type ImageListState,
} from "../image-list";
import { VENUE_PHOTO_UPLOAD, useImageUpload, type XhrFactory } from "./use-image-upload";

// Trạng thái ảnh của form cụm sân: danh sách chung (image-list.ts) + hàng đợi tải lên + câu thông báo.
// Mỗi lần thay đổi, dữ liệu gửi API (toPayload) được đẩy cho form qua `onPayload`; ảnh đang tải / lỗi
// chưa nằm trong dữ liệu đó (AC-05.3).

export type ImagePayload = { coverImage: VenueImageInput | null; gallery: VenueImageInput[] };

const revoke = (item: ImageItem | null | undefined) => {
  if (item && isUploadItem(item) && item.previewUrl) URL.revokeObjectURL(item.previewUrl);
};

export function useVenueImages(
  initial: VenueImages,
  onPayload: (payload: ImagePayload) => void,
  createXhr?: XhrFactory,
) {
  const [list, setList] = useState<ImageListState>(() => fromImages(initial, newUuid));
  const listRef = useRef(list);
  /** Câu hiện cho người dùng (hết chỗ, ảnh không được thêm, bìa cũ bị gỡ); null = không có. */
  const [notice, setNotice] = useState<string | null>(null);
  /** Câu đọc cho trình đọc màn hình sau mỗi thao tác (vùng aria-live="polite"). */
  const [announcement, setAnnouncement] = useState("");

  const commit = useCallback((next: ImageListState) => {
    listRef.current = next;
    setList(next);
  }, []);

  const upload = useImageUpload(
    {
      onProgress: (uid, percent) =>
        commit(patchUpload(listRef.current, uid, { progress: percent })),
      onDone: (uid, media) => {
        const item = orderedItems(listRef.current).find((i) => i.uid === uid);
        revoke(item);
        commit(
          patchUpload(listRef.current, uid, {
            status: "done",
            progress: 100,
            mediaId: media.mediaId,
            url: media.url,
            previewUrl: undefined,
            errorCode: undefined,
          }),
        );
      },
      onError: (uid, code) =>
        commit(patchUpload(listRef.current, uid, { status: "error", errorCode: code })),
    },
    createXhr,
    VENUE_PHOTO_UPLOAD,
  );

  // Đẩy dữ liệu gửi API cho form khi thật sự đổi (tiến độ tải không đổi dữ liệu này)
  const payload = useMemo(() => toPayload(list), [list]);
  const payloadKey = JSON.stringify(payload);
  const lastKey = useRef(payloadKey);
  const onPayloadRef = useRef(onPayload);
  useEffect(() => {
    onPayloadRef.current = onPayload;
  });
  useEffect(() => {
    if (lastKey.current === payloadKey) return;
    lastKey.current = payloadKey;
    onPayloadRef.current(payload);
  }, [payload, payloadKey]);

  // Rời form: thu hồi mọi URL xem trước còn lại (hàng đợi tự huỷ trong useImageUpload)
  useEffect(
    () => () => {
      for (const item of orderedItems(listRef.current)) revoke(item);
    },
    [],
  );

  const dropItem = (item: ImageItem | null) => {
    if (!item) return;
    upload.cancel(item.uid);
    revoke(item);
  };

  const actions = {
    addFiles(files: readonly File[]) {
      if (files.length === 0) return;
      const result = addFiles(listRef.current, files, {
        makeUid: newUuid,
        makePreview: (file) => URL.createObjectURL(file),
      });
      commit(result.state);
      setNotice(result.message);
      if (result.accepted.length > 0) {
        setAnnouncement(`Đang tải ${result.accepted.length} ảnh`);
        upload.enqueue(result.accepted);
      }
    },
    addLibrary(key: string) {
      const before = listRef.current;
      const result = addLibrary(before, key, newUuid);
      commit(result.state);
      setNotice(result.message);
      if (result.state !== before) setAnnouncement("Đã thêm ảnh mẫu");
    },
    setCover(uid: string) {
      const result = setCover(listRef.current, uid);
      dropItem(result.dropped);
      commit(result.state);
      setNotice(result.message);
      setAnnouncement("Đã đặt làm ảnh bìa");
    },
    move(uid: string, delta: -1 | 1) {
      const next = move(listRef.current, uid, delta);
      if (next === listRef.current) return;
      commit(next);
      const position = next.gallery.findIndex((i) => i.uid === uid) + 1;
      setAnnouncement(`Đã chuyển ảnh tới vị trí ${position} trong bộ ảnh`);
    },
    reorder(from: number, to: number) {
      const next = reorder(listRef.current, from, to);
      if (next === listRef.current) return;
      commit(next);
      setAnnouncement(`Đã chuyển ảnh tới vị trí ${to + 1} trong bộ ảnh`);
    },
    remove(uid: string) {
      const result = remove(listRef.current, uid);
      dropItem(result.removed);
      commit(result.state);
      setNotice(null);
      setAnnouncement("Đã gỡ ảnh khỏi danh sách");
    },
    setAlt(uid: string, alt: string) {
      commit(patchUpload(listRef.current, uid, { alt }));
    },
    retry(uid: string) {
      commit(
        patchUpload(listRef.current, uid, {
          status: "uploading",
          progress: 0,
          errorCode: undefined,
        }),
      );
      setAnnouncement("Đang tải lại ảnh");
      upload.retry(uid);
    },
    /** Quay về ảnh đã lưu (Huỷ thay đổi, lưu xong): huỷ mọi lần tải đang chạy. */
    reset(images: VenueImages) {
      for (const item of orderedItems(listRef.current)) dropItem(item);
      const next = fromImages(images, newUuid);
      commit(next);
      lastKey.current = JSON.stringify(toPayload(next));
      setNotice(null);
      setAnnouncement("");
    },
  };

  return { list, payload, pending: hasPending(list), notice, announcement, actions };
}

export type VenueImagesController = ReturnType<typeof useVenueImages>;
