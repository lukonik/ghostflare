import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogContent,
  AlertDialogTitle,
  AlertDialogDescription,
} from "@ui-sdk/react/alert-dialog";
import { Button } from "@ui-sdk/react/button";
import { Input } from "@ui-sdk/react/input";
import { useEffect, useRef, useState } from "react";
import { AdminError, adminRequest } from "../api";

export function ReauthDialog({
  email,
  onCancel,
  onSuccess,
}: {
  email: string;
  onCancel: () => void;
  onSuccess: () => void;
}) {
  const password = useRef<HTMLInputElement>(null);
  const code = useRef<HTMLInputElement>(null);
  const [challenge, setChallenge] = useState<"2FA_NEW_DEVICE_DETECTED" | "2FA_TOKEN_REQUIRED">();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    if (challenge) code.current?.focus();
  }, [challenge]);
  useEffect(() => {
    if (!sent) return;
    const timer = window.setTimeout(() => setSent(false), 15000);
    return () => window.clearTimeout(timer);
  }, [sent]);

  async function submit(resend = false) {
    if (controller.current) return;
    const token = code.current?.value.trim();
    if (!resend) {
      if (!challenge && !password.current?.value) return setError("Please enter a password");
      if (challenge && !token) return setError("Verification code is required");
      if (challenge && !/^\d{6}$/.test(token ?? ""))
        return setError("Verification code must be 6 numbers");
    }
    const request = new AbortController();
    controller.current = request;
    setError("");
    setBusy(true);
    try {
      if (challenge)
        await adminRequest(
          "session/verify/",
          resend ? "POST" : "PUT",
          resend ? undefined : { token },
          request.signal,
        );
      else
        await adminRequest(
          "session/",
          "POST",
          { username: email, password: password.current?.value },
          request.signal,
        );
      if (request.signal.aborted) return;
      if (resend) {
        if (code.current) code.current.value = "";
        setSent(true);
      } else onSuccess();
    } catch (e) {
      if (request.signal.aborted) return;
      if (
        !challenge &&
        e instanceof AdminError &&
        e.status === 403 &&
        (e.code === "2FA_NEW_DEVICE_DETECTED" || e.code === "2FA_TOKEN_REQUIRED")
      ) {
        setChallenge(e.code);
      } else if (challenge && !resend && e instanceof AdminError && e.status === 401) {
        setError("Your verification code is incorrect.");
      } else setError(e instanceof AdminError ? e.message : "Couldn’t sign in. Please try again.");
    } finally {
      controller.current = null;
      setBusy(false);
    }
  }
  const newDevice = challenge === "2FA_NEW_DEVICE_DETECTED";
  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onCancel();
      }}
    >
      <AlertDialogBackdrop className="fixed inset-0 z-50 bg-black/30" />
      <AlertDialogContent
        initialFocus={() => password.current}
        className="fixed inset-x-0 top-[20%] z-50 mx-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-auto rounded-lg bg-white p-6 text-[13px] leading-5 shadow-lg"
        style={{ transform: "translateY(-20%)" }}
      >
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <AlertDialogTitle className="text-[17px] leading-6 font-semibold tracking-tight">
            {challenge
              ? newDevice
                ? "Verify it’s really you"
                : "2FA confirmation"
              : "Are you still here?"}
          </AlertDialogTitle>
          <AlertDialogDescription className="mt-2">
            {challenge
              ? newDevice
                ? "It looks like you’re signing in from a new device. A 6-digit sign-in verification code has been sent to your email to keep your account safe."
                : "Enter the sign-in verification code sent to your email."
              : "Your authenticated session expired. Enter your password to continue where you left off."}
          </AlertDialogDescription>
          <div className="my-6 grid gap-4 font-medium">
            {challenge ? (
              <div className="relative">
                <label className="grid gap-1.5">
                  Verification code
                  <Input
                    ref={code}
                    className="staff-input h-8 w-full bg-white font-normal aria-invalid:border-[#ff4040]! pr-20!"
                    name="token"
                    autoComplete="one-time-code"
                    inputMode="numeric"
                    aria-invalid={!!error}
                    onValueChange={() => setError("")}
                  />
                </label>
                <Button
                  type="button"
                  className="absolute right-3 bottom-1.5 disabled:opacity-50"
                  disabled={busy || sent}
                  onClick={() => void submit(true)}
                >
                  {sent ? "Sent" : "Resend"}
                </Button>
              </div>
            ) : (
              <>
                <label className="grid gap-1.5">
                  Email
                  <Input
                    className="staff-input h-8 w-full bg-white font-normal"
                    name="username"
                    type="email"
                    autoComplete="username"
                    value={email}
                    readOnly
                  />
                </label>
                <label className="grid gap-1.5">
                  Password
                  <Input
                    ref={password}
                    className="staff-input h-8 w-full bg-white font-normal aria-invalid:border-[#ff4040]!"
                    name="password"
                    type="password"
                    autoComplete="current-password"
                    placeholder="•••••••••••••••"
                    aria-invalid={!!error}
                    onValueChange={() => setError("")}
                  />
                </label>
              </>
            )}
            {error && (
              <p role="alert" className="text-red-600">
                {error}
              </p>
            )}
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              onClick={onCancel}
              disabled={busy}
              className="staff-button-outline"
            >
              Cancel
            </Button>
            <Button type="submit" disabled={busy} className="staff-button-primary">
              {challenge ? "Verify" : "Sign in"}
            </Button>
          </div>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
