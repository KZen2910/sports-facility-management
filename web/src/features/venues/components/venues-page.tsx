"use client";

import { PAGE_SPACING, PageHeader } from "@/components/layout/page-header";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { venueListSearch } from "../nav";
import { TOUCH_BUTTON } from "./shared";
import { SportList } from "./sport-list";
import { VenueList } from "./venue-list";

type Tab = "venues" | "sports";

/** /admin/venues: 2 tab "Cụm sân" và "Môn thể thao" (Q11); tab nằm trên URL (?tab=sports). */
export function VenuesPage() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const tab: Tab = searchParams.get("tab") === "sports" ? "sports" : "venues";

  const changeTab = (value: string) =>
    router.replace(`${pathname}${venueListSearch(value === "sports" ? { tab: "sports" } : {})}`, {
      scroll: false,
    });

  return (
    <div className={`flex w-full flex-1 flex-col px-4 lg:px-8 ${PAGE_SPACING}`}>
      <PageHeader
        title="Cụm sân"
        description="Quản lý cụm sân, sân con và các môn thể thao."
        actions={
          tab === "venues" && (
            <Button asChild className={TOUCH_BUTTON}>
              <Link href="/admin/venues/new">
                <Plus aria-hidden="true" />
                Thêm cụm sân
              </Link>
            </Button>
          )
        }
      />

      <Tabs value={tab} onValueChange={changeTab} className="gap-4">
        <TabsList className="w-full group-data-horizontal/tabs:h-auto sm:w-fit">
          <TabsTrigger value="venues" className="h-11 flex-1 sm:flex-none lg:h-8">
            Cụm sân
          </TabsTrigger>
          <TabsTrigger value="sports" className="h-11 flex-1 sm:flex-none lg:h-8">
            Môn thể thao
          </TabsTrigger>
        </TabsList>
        <TabsContent value="venues">{tab === "venues" && <VenueList />}</TabsContent>
        <TabsContent value="sports">{tab === "sports" && <SportList />}</TabsContent>
      </Tabs>
    </div>
  );
}
