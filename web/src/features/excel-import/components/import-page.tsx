"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  CircleCheck,
  Download,
  FileSpreadsheet,
  Info,
  Loader2,
  TriangleAlert,
} from "lucide-react";
import { SelectField } from "@/components/form/select-field";
import { PAGE_SPACING, PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/feedback/empty-state";
import { ConfirmDialog } from "@/components/feedback/confirm-dialog";
import { ErrorState } from "@/components/layout/error-state";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { fetchXlsx, saveBlob } from "@/features/excel-export/download";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { useVenue, useVenueList } from "@/features/venues/api";
import { isApiError } from "@/lib/api";
import { formatOpeningHours } from "@/lib/format";
import { toast } from "@/lib/toast";
import { parseId } from "@/features/pricing/nav";
import { TEMPLATE_FALLBACK_NAME, importPath, pricingPath } from "../constants";
import {
  CONFIRM_NOTE,
  confirmDetail,
  confirmTitle,
  doneDetail,
  doneTitle,
  nameKey,
  venueWarnings,
  warningsOf,
} from "../copy";
import {
  IMPORT_MESSAGES,
  TEMPLATE_FALLBACK_MESSAGE,
  VENUE_LOAD_ERROR,
  isForbiddenImport,
} from "../errors";
import { templateUrl } from "../api";
import { useImport, type ImportState } from "../use-import";
import { ConfirmBar, type ConfirmBarMode, DEMO_NOTE } from "./confirm-bar";
import { FilterGroup, type ImportFilter } from "./filter-group";
import { PreviewCourtCard, WarningLine } from "./preview-court-card";
import { PreviewSummary } from "./preview-summary";
import { ErrorBanner, RowErrorList } from "./row-error-list";
import { UploadZone } from "./upload-zone";
import type { PreviewData } from "../types";

// /admin/import?venueId= (design excel-import 5.1, ui-design): 3 bước Tải file mẫu → Chọn file → Xem
// trước. 375px xếp dọc; từ 1024px cột trái là bước 1–2, cột phải là xem trước + thanh xác nhận.

const VENUE_PAGE_SIZE = 50;

type Discard = { kind: "back" } | { kind: "pick" } | { kind: "file"; file: File } | null;

export function ImportPage() {
  const router = useRouter();
  const params = useSearchParams();
  const venueId = parseId(params.get("venueId"));
  const pick = (id: number) => router.replace(importPath(id));

  return (
    <div className={`flex w-full flex-1 flex-col px-4 pb-32 lg:px-8 lg:pb-10 ${PAGE_SPACING}`}>
      {venueId === null ? (
        <VenuePicker onPick={pick} />
      ) : (
        <ImportContent key={venueId} venueId={venueId} />
      )}
    </div>
  );
}

function VenuePicker({ onPick }: { onPick: (id: number) => void }) {
  const venues = useVenueList({ q: "", status: "all", page: 1, pageSize: VENUE_PAGE_SIZE });
  return (
    <>
      <PageHeader title="Nhập từ Excel" description="Chọn cụm sân cần nhập sân con và bảng giá." />
      {venues.isPending ? (
        <div role="status" className="flex flex-col gap-2 sm:max-w-70">
          <span className="sr-only">Đang tải danh sách cụm sân</span>
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-11 w-full" />
        </div>
      ) : venues.isError ? (
        <ErrorState
          headingLevel="h2"
          title="Không tải được danh sách cụm sân"
          message="Vui lòng thử lại."
          onRetry={() => void venues.refetch()}
        />
      ) : venues.data.data.length === 0 ? (
        <EmptyState
          title="Chưa có cụm sân"
          description="Thêm cụm sân và sân con trước khi nhập từ Excel."
          action={
            <Button asChild className="h-11">
              <Link href="/admin/venues/new">Thêm cụm sân</Link>
            </Button>
          }
        />
      ) : (
        <div className="sm:max-w-70">
          <SelectField
            id="import-venue"
            label="Cụm sân"
            value=""
            onChange={(v) => onPick(Number(v))}
            options={venues.data.data.map((v) => ({
              value: String(v.id),
              label: v.isActive ? v.name : `${v.name} · Ngừng hoạt động`,
            }))}
            placeholder="Chọn cụm sân"
          />
        </div>
      )}
    </>
  );
}

function ImportContent({ venueId }: { venueId: number }) {
  const router = useRouter();
  const venue = useVenue(venueId);
  const importer = useImport(venueId);
  const { state } = importer;
  const inputRef = useRef<HTMLInputElement | null>(null);
  const bypassRef = useRef(false);
  const [discard, setDiscard] = useState<Discard>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const previewReady = state.kind === "preview" && state.outcome === "ready";
  useUnsavedChangesGuard(previewReady);

  const notFound =
    venue.isError &&
    isApiError(venue.error) &&
    (venue.error.code === "VENUE_NOT_FOUND" || venue.error.code === "BAD_REQUEST");
  const data = venue.data;
  const locked = !data || importer.confirming;

  const downloadTemplate = async (): Promise<void> => {
    if (downloading || !data) return;
    setDownloading(true);
    try {
      saveBlob(
        await fetchXlsx(templateUrl(venueId), {
          fallbackName: data.slug ? `mau-nhap_${data.slug}.xlsx` : TEMPLATE_FALLBACK_NAME,
        }),
      );
    } catch (error) {
      if (isApiError(error) && error.status === 401) {
        const next = `${window.location.pathname}${window.location.search}`;
        router.push(`/login?next=${encodeURIComponent(next)}`);
        return;
      }
      if (isForbiddenImport(error)) router.refresh();
      toast.error(
        isApiError(error) && error.code === "VENUE_NOT_FOUND"
          ? IMPORT_MESSAGES.venueNotFound
          : TEMPLATE_FALLBACK_MESSAGE,
        { action: { label: "Thử lại", onClick: () => void downloadTemplate() } },
      );
    } finally {
      setDownloading(false);
    }
  };

  // Bản xem trước chưa xác nhận: chọn file khác / rời trang phải hỏi trước
  const beforePick = (): boolean => {
    if (bypassRef.current) {
      bypassRef.current = false;
      return true;
    }
    if (previewReady) {
      setDiscard({ kind: "pick" });
      return false;
    }
    return true;
  };
  const pickOther = () => {
    if (previewReady) setDiscard({ kind: "pick" });
    else inputRef.current?.click();
  };
  const onFile = (file: File) => {
    if (previewReady) setDiscard({ kind: "file", file });
    else void importer.selectFile(file);
  };
  const runDiscard = () => {
    const target = discard;
    setDiscard(null);
    if (!target) return;
    if (target.kind === "back") {
      importer.discard();
      router.push(pricingPath(venueId));
    } else if (target.kind === "file") {
      importer.discard();
      void importer.selectFile(target.file);
    } else {
      importer.discard();
      bypassRef.current = true;
      setTimeout(() => inputRef.current?.click(), 0);
    }
  };

  const backLink = (
    <Link
      href={pricingPath(venueId)}
      onClick={(event) => {
        if (previewReady) {
          event.preventDefault();
          setDiscard({ kind: "back" });
        }
      }}
      className="focus-ring flex min-h-11 w-fit items-center gap-1 rounded-sm text-sm text-muted-foreground hover:text-foreground"
    >
      <ArrowLeft className="size-4" aria-hidden="true" />
      Bảng giá
    </Link>
  );

  if (notFound) {
    return (
      <>
        <PageHeader title="Nhập từ Excel" />
        <EmptyState
          title="Không tìm thấy cụm sân"
          action={
            <Button asChild className="h-11">
              <Link href="/admin/venues">Về danh sách cụm sân</Link>
            </Button>
          }
        />
      </>
    );
  }

  const barMode: ConfirmBarMode | null =
    state.kind === "confirming"
      ? "busy"
      : state.kind === "preview"
        ? state.outcome === "ready"
          ? importer.demo
            ? "demo"
            : "ready"
          : "locked"
        : null;

  return (
    <>
      <PageHeader
        breadcrumbs={backLink}
        title="Nhập từ Excel"
        description={
          data ? (
            <>
              {data.name} · Mở cửa {formatOpeningHours(data.openTime, data.closeTime)}
            </>
          ) : venue.isError ? null : (
            <span role="status" className="flex flex-col gap-1.5">
              <span className="sr-only">Đang tải cụm sân</span>
              <Skeleton className="h-5 w-60" />
              <Skeleton className="h-4 w-44" />
            </span>
          )
        }
      />
      {venue.isError ? (
        <ErrorState
          headingLevel="h2"
          title={VENUE_LOAD_ERROR}
          message="Vui lòng thử lại."
          onRetry={() => void venue.refetch()}
        />
      ) : (
        <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[25rem_1fr] lg:items-start">
          <div className="flex flex-col gap-4">
            <TemplateStep
              disabled={locked || downloading}
              downloading={downloading}
              onDownload={() => void downloadTemplate()}
            />
            <section
              aria-labelledby="import-step-2"
              className="flex flex-col gap-3 rounded-xl border p-4 lg:p-6"
            >
              <h2 id="import-step-2" className="text-base font-semibold">
                2. Chọn file đã sửa
              </h2>
              <UploadZone
                reading={importer.reading}
                disabled={locked}
                fileName={state.kind === "reading" ? state.fileName : undefined}
                onFile={onFile}
                inputRef={inputRef}
                onBeforePick={beforePick}
              />
            </section>
          </div>
          <ResultPanel
            state={state}
            demo={importer.demo}
            venueId={venueId}
            venueCourts={data?.courts ?? []}
            barMode={barMode}
            onConfirm={() => setConfirmOpen(true)}
            onPickOther={pickOther}
            onChooseFile={() => inputRef.current?.click()}
          />
        </div>
      )}
      <ImportDialogs
        state={state}
        confirmOpen={confirmOpen}
        onConfirmOpenChange={setConfirmOpen}
        onConfirm={() => {
          void importer.confirm();
          setConfirmOpen(false);
        }}
        discardOpen={discard !== null}
        onDiscardOpenChange={(open) => !open && setDiscard(null)}
        onDiscard={runDiscard}
      />
    </>
  );
}

function TemplateStep({
  disabled,
  downloading,
  onDownload,
}: {
  disabled: boolean;
  downloading: boolean;
  onDownload: () => void;
}) {
  return (
    <section
      aria-labelledby="import-step-1"
      className="flex flex-col gap-3 rounded-xl border p-4 lg:p-6"
    >
      <h2 id="import-step-1" className="text-base font-semibold">
        1. Tải file mẫu
      </h2>
      <p className="text-sm text-muted-foreground">
        File mẫu có sẵn sân con và bảng giá hiện tại của cụm. Sửa trong Excel rồi chọn lại ở bước 2.
      </p>
      <Button
        type="button"
        variant="outline"
        className="h-11 w-full lg:w-fit"
        disabled={disabled}
        aria-busy={downloading}
        onClick={onDownload}
      >
        {downloading ? (
          <Loader2 className="animate-spin" aria-hidden="true" />
        ) : (
          <Download aria-hidden="true" />
        )}
        Tải file mẫu
      </Button>
    </section>
  );
}

/** Bước 3: vùng xem trước, khung "Đã nhập" và thanh xác nhận. */
function ResultPanel({
  state,
  demo,
  venueId,
  venueCourts,
  barMode,
  onConfirm,
  onPickOther,
  onChooseFile,
}: {
  state: ImportState;
  demo: boolean;
  venueId: number;
  venueCourts: readonly { id: number; name: string }[];
  barMode: ConfirmBarMode | null;
  onConfirm: () => void;
  onPickOther: () => void;
  onChooseFile: () => void;
}) {
  const [filter, setFilter] = useState<ImportFilter>("all");
  return (
    <section
      aria-labelledby="import-step-3"
      className="flex flex-col gap-4 rounded-xl border p-4 lg:p-6"
    >
      <h2 id="import-step-3" className="text-base font-semibold">
        3. Xem trước thay đổi
      </h2>
      <PreviewArea
        state={state}
        demo={demo}
        filter={filter}
        onFilter={setFilter}
        venueCourts={venueCourts}
        onPickOther={onChooseFile}
      />
      {state.kind === "done" && (
        <div
          role="status"
          className="flex flex-col gap-2 rounded-xl border border-green-200 bg-green-50 p-4 text-green-900 dark:border-green-900 dark:bg-green-950 dark:text-green-100"
        >
          <p className="flex items-center gap-2 font-medium">
            <CircleCheck className="size-5 shrink-0" aria-hidden="true" />
            {doneTitle(state.result)}
          </p>
          <p className="text-sm">{doneDetail(state.result)}</p>
          <Button asChild className="h-11 w-fit">
            <Link href={pricingPath(venueId)}>Xem bảng giá</Link>
          </Button>
        </div>
      )}
      {barMode && (
        <ConfirmBar
          mode={barMode}
          expiresAt={state.kind === "preview" ? state.data.expiresAt : null}
          lockedNote={
            state.kind === "preview" && state.outcome === "noChange" ? NO_CHANGE_MESSAGE : undefined
          }
          onConfirm={onConfirm}
          onPickOther={onPickOther}
        />
      )}
    </section>
  );
}

/** Hộp thoại xác nhận nhập và hộp thoại "Bỏ bản xem trước?". */
function ImportDialogs({
  state,
  confirmOpen,
  onConfirmOpenChange,
  onConfirm,
  discardOpen,
  onDiscardOpenChange,
  onDiscard,
}: {
  state: ImportState;
  confirmOpen: boolean;
  onConfirmOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  discardOpen: boolean;
  onDiscardOpenChange: (open: boolean) => void;
  onDiscard: () => void;
}) {
  return (
    <>
      {(state.kind === "preview" || state.kind === "confirming") && state.data.previewId && (
        <ConfirmDialog
          open={confirmOpen && (state.kind === "confirming" || state.outcome === "ready")}
          onOpenChange={onConfirmOpenChange}
          title={confirmTitle(state.data.summary)}
          description={
            <>
              <p>{CONFIRM_NOTE}</p>
              {confirmDetail(state.data.courts) && <p>{confirmDetail(state.data.courts)}</p>}
            </>
          }
          confirmLabel="Xác nhận nhập"
          pending={state.kind === "confirming"}
          onConfirm={onConfirm}
        />
      )}
      <ConfirmDialog
        open={discardOpen}
        onOpenChange={onDiscardOpenChange}
        title="Bạn chưa xác nhận nhập. Bỏ bản xem trước?"
        description={<p>Dữ liệu trong file chưa được ghi vào hệ thống.</p>}
        confirmLabel="Bỏ"
        cancelLabel="Giữ lại"
        onConfirm={onDiscard}
      />
    </>
  );
}

export const NO_CHANGE_MESSAGE = "File không có thay đổi nào so với dữ liệu hiện tại";

function PreviewArea({
  state,
  demo,
  filter,
  onFilter,
  venueCourts,
  onPickOther,
}: {
  state: ImportState;
  demo: boolean;
  filter: ImportFilter;
  onFilter: (value: ImportFilter) => void;
  venueCourts: readonly { id: number; name: string }[];
  onPickOther: () => void;
}) {
  if (state.kind === "idle" || state.kind === "done") {
    return state.kind === "done" ? null : <HowTo />;
  }
  if (state.kind === "reading") return <ReadingSkeleton />;
  if (state.kind === "fileError") {
    return (
      <div
        role="alert"
        className="flex flex-col items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-red-900 dark:border-red-900 dark:bg-red-950 dark:text-red-100"
      >
        <p className="flex items-start gap-2 font-medium">
          <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          {state.message}
        </p>
        <p className="text-sm break-all">{state.fileName}</p>
        <Button
          type="button"
          variant="outline"
          className="h-11 bg-background"
          onClick={onPickOther}
        >
          Chọn file khác
        </Button>
      </div>
    );
  }
  return (
    <PreviewBody
      data={state.data}
      outcome={state.kind === "preview" ? state.outcome : "ready"}
      demo={demo}
      filter={filter}
      onFilter={onFilter}
      venueCourts={venueCourts}
    />
  );
}

function HowTo() {
  return (
    <div data-tour-state="empty" className="flex flex-col gap-3 text-sm">
      <p className="flex items-center gap-2 font-medium">
        <FileSpreadsheet className="size-5 text-muted-foreground" aria-hidden="true" />
        Chưa chọn file
      </p>
      <ol className="flex list-decimal flex-col gap-1 pl-5 text-muted-foreground">
        <li>Tải file mẫu về máy.</li>
        <li>Thêm hoặc sửa sân con và bảng giá trong Excel.</li>
        <li>Chọn file đó ở bước 2 để xem trước, rồi xác nhận nhập.</li>
      </ol>
    </div>
  );
}

function ReadingSkeleton() {
  return (
    <div role="status" className="flex flex-col gap-3">
      <span className="sr-only">Đang tải xem trước</span>
      <div className="grid grid-cols-3 gap-2">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-16" />
        ))}
      </div>
      <Skeleton className="h-28 w-full rounded-xl" />
      <Skeleton className="h-28 w-full rounded-xl" />
    </div>
  );
}

function PreviewBody({
  data,
  outcome,
  demo,
  filter,
  onFilter,
  venueCourts,
}: {
  data: PreviewData;
  outcome: "errors" | "noChange" | "ready";
  demo: boolean;
  filter: ImportFilter;
  onFilter: (value: ImportFilter) => void;
  venueCourts: readonly { id: number; name: string }[];
}) {
  const hasErrors = data.errors.length > 0 || data.summary.errorCount > 0;
  const withWarnings = data.courts.filter((c) => warningsOf(data.warnings, c.name).length > 0);
  const cards = filter === "warnings" ? withWarnings : data.courts;
  const showErrors = filter !== "warnings";
  const showCards = filter !== "errors" && (outcome === "ready" || filter === "warnings");
  const orphan = venueWarnings(data);

  return (
    <div className="flex flex-col gap-4">
      {demo && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-lg border bg-muted p-3 text-sm"
        >
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-medium">{DEMO_NOTE}</p>
            <p className="text-muted-foreground">{IMPORT_MESSAGES.demoReadonly}</p>
          </div>
        </div>
      )}
      {outcome === "noChange" && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-lg border bg-muted p-3 text-sm"
        >
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p>{NO_CHANGE_MESSAGE}</p>
        </div>
      )}
      {outcome !== "noChange" && <FilterGroup value={filter} onChange={onFilter} />}
      {hasErrors && filter === "all" && <ErrorBanner errorCount={data.summary.errorCount} />}
      {showErrors && hasErrors && (
        <RowErrorList errors={data.errors} truncated={data.errorsTruncated} />
      )}
      {filter === "errors" && !hasErrors && (
        <p className="text-sm text-muted-foreground">Không có dòng lỗi</p>
      )}
      {outcome === "ready" && filter === "all" && <PreviewSummary summary={data.summary} />}
      {showCards && (
        <>
          {orphan.map((w, i) => (
            <WarningLine key={`${w.code}-${i}`} message={w.message} />
          ))}
          {filter === "warnings" && withWarnings.length === 0 && orphan.length === 0 && (
            <p className="text-sm text-muted-foreground">Không có cảnh báo</p>
          )}
          {cards.map((court) => (
            <PreviewCourtCard
              key={court.name}
              court={court}
              warnings={warningsOf(data.warnings, court.name)}
              currentCourtId={
                court.status === "NEW"
                  ? undefined
                  : venueCourts.find((c) => nameKey(c.name) === nameKey(court.name))?.id
              }
            />
          ))}
        </>
      )}
    </div>
  );
}
