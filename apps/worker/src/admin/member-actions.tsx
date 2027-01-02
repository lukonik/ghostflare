import { useMutation } from "@tanstack/react-query";
import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from "@ui-sdk/react/alert-dialog";
import { Button } from "@ui-sdk/react/button";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@ui-sdk/react/menu";
import { CircleCheck, Ellipsis, LoaderCircle, LogOut, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { adminRequest, getAdmin } from "./api";

type Target = { id: string; uuid: string; name: string | null; email: string };

export function MemberActions({ member }: { member: Target }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const pending = useRef(false);
  const [open, setOpen] = useState(false);
  const displayName = member.name || member.email;
  const logout = useMutation({
    retry: false,
    gcTime: 0,
    mutationFn: async () => {
      const path = `members/${encodeURIComponent(member.id)}/`;
      // The dialog can outlive a change of address or a navigation during the read.
      const { members } = await getAdmin<{ members: Target[] }>(path);
      const [current] = members;
      if (
        !trigger.current?.isConnected ||
        location.hash.split("?")[0].replace(/\/$/, "") !== "#/members/" + member.id ||
        members.length !== 1 ||
        current.id !== member.id ||
        !member.uuid ||
        current.uuid !== member.uuid ||
        current.email !== member.email ||
        current.name !== member.name
      )
        throw new Error("Member details changed.");
      await adminRequest(path + "sessions/", "DELETE");
    },
    onSuccess: () => setOpen(false),
    onSettled: () => {
      pending.current = false;
    },
  });
  const { isSuccess, reset } = logout;
  useEffect(() => {
    if (!isSuccess) return;
    const timeout = window.setTimeout(reset, 4000);
    return () => window.clearTimeout(timeout);
  }, [isSuccess, reset]);

  return (
    <>
      <Menu>
        <MenuTrigger
          ref={trigger}
          type="button"
          aria-label="Actions"
          data-testid="member-actions"
          className="grid size-8 shrink-0 place-items-center rounded-full hover:bg-gray-100"
        >
          <Ellipsis size={16} aria-hidden />
        </MenuTrigger>
        <MenuContent
          align="end"
          className="rounded-md border border-gray-200 bg-white p-1 shadow-lg"
        >
          <MenuItem
            value="logout"
            data-testid="member-actions-logout"
            className="flex cursor-pointer items-center gap-2 rounded p-2 text-[13px] leading-4 focus:bg-gray-100"
            onSelect={() => {
              logout.reset();
              setOpen(true);
            }}
          >
            <LogOut size={16} aria-hidden />
            Sign out of all devices
          </MenuItem>
        </MenuContent>
      </Menu>
      <AlertDialog open={open} onOpenChange={(next) => !pending.current && setOpen(next)}>
        <AlertDialogBackdrop className="fixed inset-0 z-40 bg-black/30" />
        <AlertDialogContent
          data-testid="logout-member-modal"
          className="fixed top-1/5 left-1/2 z-50 max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/5 overflow-auto rounded-lg bg-white p-6 text-center shadow-lg sm:text-left"
          initialFocus={() => cancel.current}
          finalFocus={() => trigger.current}
        >
          <AlertDialogTitle className="text-[17px] leading-6 font-semibold">
            Sign out member from all devices?
          </AlertDialogTitle>
          <AlertDialogDescription className="mt-2 text-[13px] leading-5">
            <strong className="break-all">{displayName}</strong> will be signed out of all active
            sessions, and will need to sign in again upon return.
          </AlertDialogDescription>
          {logout.isError && (
            <p role="alert" className="mt-3 text-sm text-red-700">
              Couldn’t sign the member out. Please try again.
            </p>
          )}
          <div className="mt-6 flex flex-col-reverse justify-end gap-2 sm:flex-row">
            <Button
              ref={cancel}
              type="button"
              disabled={logout.isPending}
              className="staff-button-outline text-[13px]! font-medium!"
              onClick={() => !pending.current && setOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              data-testid="confirm-logout-member"
              disabled={logout.isPending}
              className="grid h-8 min-w-19 place-items-center rounded-full bg-[#dc3025] px-3 text-[13px] font-semibold text-white hover:bg-red-700 disabled:opacity-60"
              onClick={() => {
                if (pending.current) return;
                pending.current = true;
                logout.mutate();
              }}
            >
              {logout.isPending ? (
                <>
                  <LoaderCircle size={16} className="animate-spin" aria-hidden />
                  <span className="sr-only">Signing out</span>
                </>
              ) : (
                "Sign out"
              )}
            </Button>
          </div>
        </AlertDialogContent>
      </AlertDialog>
      {logout.isSuccess && (
        <div className="fixed bottom-6 left-6 z-40 flex w-[290px] max-w-[calc(100%-3rem)] items-start gap-3 rounded-lg border border-black/10 bg-white p-4 text-[13px] leading-[18px] font-semibold shadow-lg">
          <CircleCheck aria-hidden size={16} className="shrink-0 fill-emerald-500 text-white" />
          <span role="status" className="wrap-anywhere">
            {displayName} has been signed out from all devices.
          </span>
          <Button
            type="button"
            aria-label="Close notification"
            className="absolute -top-2 -left-2 grid size-5 place-items-center rounded-full border border-black/10 bg-white"
            onClick={reset}
          >
            <X size={12} aria-hidden />
          </Button>
        </div>
      )}
    </>
  );
}
