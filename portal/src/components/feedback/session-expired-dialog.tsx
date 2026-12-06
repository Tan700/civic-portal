"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { LogIn } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { SESSION_EXPIRED_EVENT } from "@/api/client";

export function SessionExpiredDialog() {
  const [open, setOpen] = React.useState(false);
  const router = useRouter();
  const t = useTranslations("session");

  React.useEffect(() => {
    const onExpired = () => setOpen(true);
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, []);

  const handleSignInAgain = () => {
    setOpen(false);
    router.push("/login?expired=1");
  };

  return (
    <Dialog open={open}>
      <DialogContent
        hideCloseButton
        onEscapeKeyDown={(e) => e.preventDefault()}
        onPointerDownOutside={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>{t("expiredTitle")}</DialogTitle>
          <DialogDescription>{t("expiredDescription")}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="primary" onClick={handleSignInAgain}>
            <LogIn className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            <span>{t("signInAgain")}</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
