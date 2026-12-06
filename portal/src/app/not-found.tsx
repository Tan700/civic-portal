import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { FileQuestion } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export default async function NotFoundPage() {
  const t = await getTranslations("states");

  return (
    <main
      id="main-content"
      className="flex min-h-screen items-center justify-center bg-bg p-6 text-text"
    >
      <Card className="w-full max-w-md">
        <CardContent className="flex flex-col items-start gap-4 p-6">
          <div className="inline-flex items-center gap-2 text-primary">
            <FileQuestion className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
            <span className="text-sm font-semibold tabular-nums">{t("notFoundCode")}</span>
          </div>
          <h1 className="text-xl font-semibold text-text">{t("notFoundTitle")}</h1>
          <p className="text-sm text-text-muted">{t("notFoundDescription")}</p>
          <Button asChild variant="primary">
            <Link href="/overview">{t("goToOverview")}</Link>
          </Button>
        </CardContent>
      </Card>
    </main>
  );
}
