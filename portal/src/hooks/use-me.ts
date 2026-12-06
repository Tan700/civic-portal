"use client";

import { useQuery } from "@tanstack/react-query";
import { fetchMe, PortalApiError } from "@/api/client";

export function useMe(enabled = true) {
  return useQuery({
    queryKey: ["me"],
    queryFn: fetchMe,
    enabled,
    staleTime: 60 * 1000,
    retry: (failureCount, error) => {
      if (error instanceof PortalApiError && [401, 403, 404].includes(error.normalized.status)) {
        return false;
      }
      return failureCount < 1;
    }
  });
}
