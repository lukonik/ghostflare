import { useForm } from "@tanstack/react-form";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import { Input } from "@ui-sdk/react/input";
import { useState, type ReactNode } from "react";
import { z } from "zod";
import { AdminError, adminRequest } from "./api";

export type SignedIn = (created: boolean) => Promise<void>;

export function AuthFrame({
  title,
  children,
  error = "",
  signup = false,
}: {
  title: string;
  children: ReactNode;
  error?: string;
  signup?: boolean;
}) {
  return (
    <main className="min-h-screen grid place-items-center px-6 bg-[#f9fafb]">
      <div className="max-w-[400px] w-full py-12">
        <header className="flex flex-col items-center gap-5 text-center mb-9">
          <div
            aria-hidden
            className="size-15 rounded-full bg-[radial-gradient(circle_at_30%_20%,#4c5156,#161719_60%,#060709)]"
          />
          <h1
            className={
              signup
                ? "text-[2rem] font-bold tracking-tight leading-tight [font-family:Arial,sans-serif]"
                : "text-4xl font-bold tracking-tighter leading-tight"
            }
          >
            {title}
          </h1>
        </header>
        {children}
        <p
          role="alert"
          className={signup && !error ? "sr-only" : "text-red-600 mt-6 min-h-6 text-center"}
        >
          {error}
        </p>
      </div>
    </main>
  );
}

function Submit({ label, disabled, retry }: { label: string; disabled: boolean; retry: boolean }) {
  return (
    <Button
      type="submit"
      disabled={disabled}
      className={`w-full h-12 mt-4 rounded-lg text-white font-semibold hover:opacity-90 disabled:opacity-70 ${retry ? "bg-red-600" : "bg-[#15171a]"}`}
    >
      {retry ? "Retry" : label + " →"}
    </Button>
  );
}

const fields = [
  ["blogTitle", "Site title", "The Daily Awesome", "off"],
  ["name", "Full name", "Jamie Larson", "name"],
  ["email", "Email address", "jamie@example.com", "username"],
  ["password", "Password", "•••••••••••••••", "current-password"],
] as const;

export function SignIn({
  setup,
  title,
  signedIn,
  initialError = "",
}: {
  setup: boolean;
  title?: string;
  signedIn: SignedIn;
  initialError?: string;
}) {
  const [error, setError] = useState(initialError);
  const form = useForm({
    defaultValues: { blogTitle: "", name: "", email: "", password: "" },
    onSubmit: async ({ value }) => {
      const email = value.email.trim();
      if (
        !z.email().safeParse(email).success ||
        !value.password.trim() ||
        (setup && (!value.name.trim() || !value.blogTitle.trim()))
      ) {
        setError(
          setup
            ? "Fill out every field correctly to set up your site."
            : "Please fill out the form to sign in.",
        );
        return;
      }
      try {
        if (setup)
          await adminRequest("authentication/setup/", "POST", { setup: [{ ...value, email }] });
        await adminRequest("session/", "POST", { username: email, password: value.password });
        await signedIn(setup);
      } catch (e) {
        if (
          e instanceof AdminError &&
          (e.code === "2FA_NEW_DEVICE_DETECTED" || e.code === "2FA_TOKEN_REQUIRED")
        ) {
          location.hash = "/signin/verify";
        } else {
          setError(e instanceof Error ? e.message : "There was a problem on the server.");
        }
      }
    },
  });
  return (
    <AuthFrame title={setup ? "Welcome to Ghost." : (title ?? "Ghost")} error={error}>
      <form
        className="grid gap-6"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void form.handleSubmit();
        }}
      >
        {fields.slice(setup ? 0 : 2).map(([name, label, placeholder, autoComplete]) => (
          <form.Field key={name} name={name}>
            {(field) => (
              <label className="grid gap-2 font-semibold text-sm">
                {label}
                <Input
                  className="auth-input"
                  name={name}
                  value={field.state.value}
                  autoComplete={setup && name === "password" ? "new-password" : autoComplete}
                  placeholder={placeholder}
                  type={name === "password" || name === "email" ? name : "text"}
                  onValueChange={(value) => {
                    setError("");
                    field.handleChange(value);
                  }}
                />
              </label>
            )}
          </form.Field>
        ))}
        <form.Subscribe selector={(state) => state.isSubmitting}>
          {(pending) => (
            <Submit
              disabled={pending}
              retry={!setup && !!error}
              label={setup ? "Create account & start publishing" : "Sign in"}
            />
          )}
        </form.Subscribe>
      </form>
    </AuthFrame>
  );
}

export function Verify({ signedIn }: { signedIn: SignedIn }) {
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const verify = useMutation({
    mutationFn: async (value: string) => {
      if (!/^\d{6}$/.test(value.trim())) throw new Error("Verification code must be 6 numbers");
      await adminRequest("session/verify/", "PUT", { token: value.trim() });
      await signedIn(false);
    },
    onError: (e) =>
      setError(
        e instanceof AdminError && e.status === 401
          ? "Your verification code is incorrect."
          : e.message,
      ),
  });
  const resend = useMutation({
    mutationFn: () => adminRequest("session/verify/", "POST"),
    onError: (e) => setError(e.message),
    onSuccess: () => {
      setError("");
      setToken("");
      setSent(true);
      setTimeout(() => setSent(false), 15_000);
    },
  });
  const busy = verify.isPending || resend.isPending;
  return (
    <AuthFrame title="Verify it’s really you" error={error}>
      <p className="text-lg text-center text-gray-600 mb-7">
        It looks like you’re signing in from a new device. A 6-digit sign-in verification code has
        been sent to your email to keep your account safe.
      </p>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy) verify.mutate(token);
        }}
      >
        <label className="font-semibold text-sm" htmlFor="token">
          Verification code
        </label>
        <div className="relative mt-2 mb-6">
          <Input
            id="token"
            autoComplete="one-time-code"
            inputMode="numeric"
            disabled={busy}
            className="auth-input"
            value={token}
            placeholder="• • • • • •"
            onValueChange={(value) => {
              setToken(value);
              setError("");
              if (!busy && /^\d{6}$/.test(value.trim())) verify.mutate(value);
            }}
          />
          <Button
            type="button"
            className="absolute right-3 top-3 text-sm font-medium"
            disabled={busy || sent}
            onClick={() => resend.mutate()}
          >
            {sent ? "Sent" : "Resend"}
          </Button>
        </div>
        <Submit disabled={busy} label="Verify" retry={!!error} />
      </form>
    </AuthFrame>
  );
}
