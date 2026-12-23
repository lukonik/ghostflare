import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { getAdmin } from "./api";

export interface Setting {
  key: string;
  value: unknown;
}

export interface SettingsResponse {
  settings: Setting[];
}

export function publicationQuery(staffId: string | undefined) {
  return {
    queryKey: ["admin", "publication", staffId],
    queryFn: () => getAdmin<SettingsResponse>("settings/"),
  };
}

// Ghost attempts frontend access once per Admin load, even if Settings
// later changes the code. A blocked login leaves the ordinary site gate.
export function usePrivateSiteLogin(staffId: string | undefined) {
  const attempted = useRef(false);
  const { data } = useQuery({
    ...publicationQuery(staffId),
    enabled: Boolean(staffId),
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  useEffect(() => {
    if (!staffId || !data || attempted.current) return;
    attempted.current = true;
    const read = (key: string) => data.settings.find((setting) => setting.key === key)?.value;
    const password = read("password");
    if (read("is_private") !== true || typeof password !== "string" || !password) return;

    // Admin and the publication share an origin in the single Worker.
    void fetch("/private/?r=%2F", {
      method: "POST",
      credentials: "same-origin",
      redirect: "manual",
      body: new URLSearchParams({ password }),
    }).catch(() => {});
  }, [data, staffId]);
}
