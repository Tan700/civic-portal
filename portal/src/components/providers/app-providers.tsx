"use client";

import * as React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PortalApiError } from "@/api/client";
import { ToastProvider } from "@/components/ui/toast";
import { OfflineBanner } from "@/components/feedback/offline-banner";
import { SessionExpiredDialog } from "@/components/feedback/session-expired-dialog";

export function AppProviders({ children }: { children: React.ReactNode }) {
  const [queryClient] = React.useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            refetchOnWindowFocus: false,
            retry: (failureCount, error) => {
              if (
                error instanceof PortalApiError &&
                [400, 401, 403, 404, 422, 429].includes(error.normalized.status)
              ) {
                return false;
              }
              return failureCount < 1;
            }
          }
        }
      })
  );

  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <OfflineBanner />
        {children}
        <SessionExpiredDialog />
      </ToastProvider>
    </QueryClientProvider>
  );
}
