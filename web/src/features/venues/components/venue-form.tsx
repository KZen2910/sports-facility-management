"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import {
  Controller,
  useForm,
  type UseFormRegisterReturn,
  type UseFormReturn,
} from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, TriangleAlert } from "lucide-react";
import { shortName, toast } from "@/lib/toast";
import { FormAlert } from "@/components/form/form-alert";
import { SelectField } from "@/components/form/select-field";
import { TextField } from "@/components/form/text-field";
import { TextareaField } from "@/components/form/textarea-field";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { toFormError } from "@/lib/form-errors";
import { slugify } from "@/lib/slugify";
import {
  CLOSE_TIME_OPTIONS,
  OPEN_TIME_OPTIONS,
  venueSchema,
  type VenueFormValues,
  type VenueInput,
} from "@/lib/validation/venues";
import { useCreateVenue, useMediaStatus, useUpdateVenue } from "../api";
import { imagesToPayload, withImageFieldErrors } from "../image-list";
import { useVenueImages, type VenueImagesController } from "../hooks/use-venue-images";
import {
  VENUE_ERROR_MESSAGES,
  VENUE_FIELD_CODES,
  hoursConflictMessage,
  isHoursConflict,
} from "../errors";
import type { VenueImages } from "@/lib/venue-images";
import type { VenueDetail } from "../types";
import { ConfirmDialog } from "@/components/feedback/confirm-dialog";
import { TOUCH_BUTTON } from "./shared";
import { SAVING_BLOCKED_MESSAGE, VenueMediaField } from "./venue-media-field";

const FIELDS = [
  "name",
  "slug",
  "address",
  "description",
  "openTime",
  "closeTime",
  "coverImage",
  "gallery",
] as const;

const toOptions = (times: readonly string[]) => times.map((t) => ({ value: t, label: t }));
const OPEN_OPTIONS = toOptions(OPEN_TIME_OPTIONS);
const CLOSE_OPTIONS = toOptions(CLOSE_TIME_OPTIONS);

const EMPTY_VALUES: VenueFormValues = {
  name: "",
  slug: "",
  address: "",
  description: "",
  openTime: "06:00",
  closeTime: "22:00",
  coverImage: null,
  gallery: [],
};

const EMPTY_IMAGES: VenueImages = { coverImage: null, gallery: [] };

const valuesOf = (venue: VenueDetail): VenueFormValues => ({
  name: venue.name,
  slug: venue.slug,
  address: venue.address,
  description: venue.description ?? "",
  openTime: venue.openTime,
  closeTime: venue.closeTime,
  ...imagesToPayload(venue),
});

/** Thêm cụm sân (không truyền `venue`) hoặc sửa thông tin cụm sân (US-03). */
export function VenueForm({ venue }: { venue?: VenueDetail }) {
  return venue ? <EditVenueForm venue={venue} /> : <CreateVenueForm />;
}

function useVenueForm(defaultValues: VenueFormValues, initialImages: VenueImages) {
  const form = useForm<VenueFormValues, unknown, VenueInput>({
    resolver: zodResolver(venueSchema),
    defaultValues,
  });
  const [banner, setBanner] = useState<string | null>(null);
  // Danh sách ảnh (kể cả ảnh đang tải) nằm ngoài form; form chỉ nhận phần gửi được lên API (AC-05.3)
  const images = useVenueImages(initialImages, (payload) => {
    const options = { shouldDirty: true, shouldValidate: form.formState.isSubmitted };
    form.setValue("coverImage", payload.coverImage, options);
    form.setValue("gallery", payload.gallery, options);
  });

  const showServerError = (error: unknown) => {
    // 400 lỗi từng ảnh (`gallery.<i>`) → hiện dưới ô bộ ảnh
    const result = toFormError(withImageFieldErrors(error), {
      fields: FIELDS,
      messages: VENUE_ERROR_MESSAGES,
      fieldCodes: VENUE_FIELD_CODES,
    });
    result.fieldErrors.forEach(({ field, message }, i) =>
      form.setError(field, { message }, { shouldFocus: i === 0 }),
    );
    setBanner(result.banner);
  };

  return { form, images, banner, setBanner, showServerError };
}

function CreateVenueForm() {
  const router = useRouter();
  const create = useCreateVenue();
  const { form, images, banner, setBanner, showServerError } = useVenueForm(
    EMPTY_VALUES,
    EMPTY_IMAGES,
  );
  // Slug tự gợi ý từ tên cho tới khi người dùng tự sửa ô slug (Q1, TC-209). Gợi ý ghi bằng setValue
  // (không đánh dấu "đã sửa"); người dùng gõ vào ô slug thì ô thành dirty, xoá trắng thì hết dirty.
  const slugEdited = !!form.formState.dirtyFields.slug;

  const onSubmit = (input: VenueInput) => {
    if (create.isPending || images.pending) return;
    setBanner(null);
    create.mutate(input, {
      onSuccess: (venue) => {
        toast.success(`Đã lưu cụm sân "${shortName(venue.name)}"`);
        router.push(`/admin/venues/${venue.id}`);
      },
      onError: showServerError,
    });
  };

  const nameField = form.register("name", {
    onChange: (event: { target: { value: string } }) => {
      if (slugEdited) return;
      form.setValue("slug", slugify(event.target.value), {
        shouldValidate: form.formState.isSubmitted,
      });
    },
  });

  // Sau khi thêm thành công vẫn khoá nút cho tới khi chuyển trang xong (AC-03.6)
  const busy = create.isPending || create.isSuccess;

  return (
    <VenueFields
      form={form}
      images={images}
      banner={banner}
      nameField={nameField}
      slugField={form.register("slug")}
      onSubmit={onSubmit}
      busy={busy}
      secondaryAction={
        <Button asChild variant="outline" className={TOUCH_BUTTON}>
          <Link href="/admin/venues">Huỷ</Link>
        </Button>
      }
    />
  );
}

function EditVenueForm({ venue }: { venue: VenueDetail }) {
  const update = useUpdateVenue(venue.id);
  const { form, images, banner, setBanner, showServerError } = useVenueForm(valuesOf(venue), venue);
  // Đổi giờ làm N đơn sắp tới nằm ngoài khung mới (409 HOURS_CONFLICT_BOOKINGS, BR-05, TL-6)
  const [conflict, setConflict] = useState<{ count: number; input: VenueInput } | null>(null);

  const save = (input: VenueInput, confirmOutsideHours = false) => {
    if (update.isPending || images.pending) return;
    setBanner(null);
    update.mutate(
      { input, confirmOutsideHours },
      {
        onSuccess: (saved) => {
          setConflict(null);
          form.reset(valuesOf(saved));
          images.actions.reset(saved);
          toast.success(`Đã lưu cụm sân "${shortName(saved.name)}"`);
        },
        onError: (error) => {
          if (isHoursConflict(error)) {
            setConflict({ count: error.details.count, input });
            return;
          }
          setConflict(null);
          showServerError(error);
        },
      },
    );
  };

  const slug = form.watch("slug");
  const slugChanged = slug.trim().toLowerCase() !== venue.slug;

  return (
    <>
      <VenueFields
        form={form}
        images={images}
        banner={banner}
        nameField={form.register("name")}
        slugField={form.register("slug")}
        slugWarning={slugChanged ? "Link cũ sẽ không còn dùng được" : undefined}
        onSubmit={(input) => save(input)}
        busy={update.isPending}
        secondaryAction={
          form.formState.isDirty ? (
            <Button
              type="button"
              variant="outline"
              className={TOUCH_BUTTON}
              disabled={update.isPending}
              onClick={() => {
                form.reset(valuesOf(venue));
                images.actions.reset(venue);
                setBanner(null);
              }}
            >
              Huỷ thay đổi
            </Button>
          ) : null
        }
      />
      <ConfirmDialog
        open={conflict !== null}
        onOpenChange={(open) => !open && setConflict(null)}
        title="Đổi giờ mở cửa?"
        description={<p>{hoursConflictMessage(conflict?.count ?? 0)}</p>}
        confirmLabel="Vẫn lưu"
        pending={update.isPending}
        onConfirm={() => conflict && save(conflict.input, true)}
      />
    </>
  );
}

type VenueFieldsProps = {
  form: UseFormReturn<VenueFormValues, unknown, VenueInput>;
  images: VenueImagesController;
  banner: string | null;
  nameField: UseFormRegisterReturn<"name">;
  slugField: UseFormRegisterReturn<"slug">;
  slugWarning?: string;
  onSubmit: (input: VenueInput) => void;
  busy: boolean;
  secondaryAction: ReactNode;
};

function VenueFields({
  form,
  images,
  banner,
  nameField,
  slugField,
  slugWarning,
  onSubmit,
  busy,
  secondaryAction,
}: VenueFieldsProps) {
  const { errors } = form.formState;
  const mediaStatus = useMediaStatus();
  return (
    <form noValidate onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-6">
      {banner && <FormAlert message={banner} />}
      <FieldGroup className="gap-5">
        <TextField
          id="venue-name"
          label="Tên cụm sân"
          autoComplete="off"
          error={errors.name}
          registration={nameField}
        />
        <TextField
          id="venue-slug"
          label="Đường dẫn (slug)"
          autoComplete="off"
          description="Chữ thường không dấu, số và dấu gạch ngang. Ví dụ: san-pickleball-anh-duong"
          error={errors.slug}
          registration={slugField}
        />
        {slugWarning && (
          <p
            role="status"
            className="-mt-3 flex items-center gap-2 text-sm text-amber-700 dark:text-amber-400"
          >
            <TriangleAlert className="size-4 shrink-0" aria-hidden="true" />
            {slugWarning}
          </p>
        )}
        <TextField
          id="venue-address"
          label="Địa chỉ"
          autoComplete="street-address"
          error={errors.address}
          registration={form.register("address")}
        />
        <TextareaField
          id="venue-description"
          label="Mô tả (không bắt buộc)"
          rows={4}
          error={errors.description}
          registration={form.register("description")}
        />
        <div className="grid grid-cols-2 gap-4">
          <Controller
            control={form.control}
            name="openTime"
            render={({ field }) => (
              <SelectField
                id="venue-open-time"
                label="Giờ mở cửa"
                name={field.name}
                value={field.value}
                onChange={(value) => {
                  field.onChange(value);
                  // Lỗi so sánh giờ nằm ở ô giờ đóng: đổi giờ mở sau khi đã bấm Lưu thì kiểm lại ô đó
                  if (form.formState.isSubmitted) void form.trigger("closeTime");
                }}
                onBlur={field.onBlur}
                options={OPEN_OPTIONS}
                error={errors.openTime}
              />
            )}
          />
          <Controller
            control={form.control}
            name="closeTime"
            render={({ field }) => (
              <SelectField
                id="venue-close-time"
                label="Giờ đóng cửa"
                name={field.name}
                value={field.value}
                onChange={(value) => {
                  field.onChange(value);
                  // Đổi giờ đóng sau khi đã bấm Lưu: kiểm lại ngay để lỗi cũ biến mất
                  if (form.formState.isSubmitted) void form.trigger("closeTime");
                }}
                onBlur={field.onBlur}
                options={CLOSE_OPTIONS}
                error={errors.closeTime}
              />
            )}
          />
        </div>
        <p className="-mt-2 text-sm text-muted-foreground">
          Giờ Việt Nam, áp dụng cho mọi ngày trong tuần. Chọn 24:00 nếu sân mở tới nửa đêm.
        </p>
        <VenueMediaField
          media={images}
          status={mediaStatus}
          errors={imageErrors(errors.coverImage, errors.gallery)}
        />
      </FieldGroup>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {secondaryAction}
        <Button
          type="submit"
          className={TOUCH_BUTTON}
          disabled={busy || images.pending}
          aria-busy={busy}
          aria-describedby={images.pending ? "venue-save-blocked" : undefined}
        >
          {busy && <Loader2 className="animate-spin" aria-hidden="true" />}
          {busy ? "Đang lưu..." : "Lưu"}
        </Button>
      </div>
      {images.pending && (
        <p
          id="venue-save-blocked"
          role="status"
          className="-mt-3 text-sm text-muted-foreground sm:text-right"
        >
          {SAVING_BLOCKED_MESSAGE}
        </p>
      )}
    </form>
  );
}

type MessageHolder = { message?: string };

/**
 * Lỗi của phần ảnh: ảnh bìa, và bộ ảnh ở mọi dạng RHF có thể trả (lỗi gắn thẳng vào ô `gallery` từ API,
 * `root`, hoặc lỗi từng ảnh `gallery.<i>` từ Zod).
 */
function imageErrors(cover: unknown, gallery: unknown): MessageHolder[] {
  const holders: MessageHolder[] = [];
  const add = (value: unknown) => {
    if (typeof value === "object" && value !== null && "message" in value) {
      const { message } = value as MessageHolder;
      if (typeof message === "string" && message !== "") holders.push({ message });
    }
  };
  add(cover);
  if (Array.isArray(gallery)) gallery.forEach(add);
  else if (typeof gallery === "object" && gallery !== null) {
    add(gallery);
    add((gallery as { root?: unknown }).root);
  }
  return holders;
}
