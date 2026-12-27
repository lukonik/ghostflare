import { Button } from "@ui-sdk/react/button";
import { CircleCheck, TriangleAlert, X } from "lucide-react";
import { useEffect, useState } from "react";

type Notice = { message: string; error: boolean };
export type SetPreviewNotice = (notice: Notice | undefined) => void;

// Share and Test use the same corner of the dialog. Show the latest result.
export function usePreviewNotice() {
  const [current, setNotice] = useState<Notice>();
  useEffect(() => {
    if (!current) return;
    const timer = window.setTimeout(() => setNotice(undefined), 4000);
    return () => window.clearTimeout(timer);
  }, [current]);

  const notice = current && (
    <div
      role={current.error ? "alert" : "status"}
      className="fixed bottom-4 left-4 z-50 flex w-[290px] max-w-[calc(100vw-2rem)] items-start gap-2.5 rounded-lg border border-black/5 bg-white p-[15px] text-sm leading-[18px] font-medium sm:bottom-6 sm:left-6"
      style={{ boxShadow: "0 4px 16px #0002" }}
    >
      {current.error ? (
        <TriangleAlert aria-hidden size={18} className="shrink-0 fill-[#ff5950] text-white" />
      ) : (
        <CircleCheck aria-hidden size={18} className="shrink-0 fill-[#00b779] text-white" />
      )}
      <span className="wrap-anywhere">{current.message}</span>
      <Button
        type="button"
        aria-label="Dismiss notification"
        onClick={() => setNotice(undefined)}
        className="absolute -top-1.5 -left-1.5 grid size-5 place-items-center rounded-full border border-black/10 bg-white"
      >
        <X aria-hidden size={12} />
      </Button>
    </div>
  );
  return { notice, setNotice };
}
