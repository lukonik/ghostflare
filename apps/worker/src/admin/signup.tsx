import { useForm } from "@tanstack/react-form";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import { Input } from "@ui-sdk/react/input";
import { useEffect, useState } from "react";
import { AdminError, adminRequest, getAdmin } from "./api";
import { AuthFrame, type SignedIn } from "./sign-in";

function invitationEmail(token: string) {
  if (!/^[A-Za-z0-9_-]+$/.test(token)) return null;
  try {
    return atob(token.replace(/-/g, "+").replace(/_/g, "/")).split("|")[1] || null;
  } catch {
    return null;
  }
}

interface SignupProps {
  token: string;
  signedIn: SignedIn;
  returnToSignin: (message: string) => void;
}

export function Signup({ token, signedIn, returnToSignin }: SignupProps) {
  const email = invitationEmail(token);
  const { data, isPending } = useQuery({
    queryKey: ["admin", "invitation", email],
    enabled: Boolean(email),
    queryFn: () =>
      getAdmin<{ invitation: [{ valid: boolean }] }>(
        "authentication/invitation/?" + new URLSearchParams({ email: email! }),
      ),
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const rejection = !email
    ? "Invalid token."
    : data?.invitation[0]?.valid === false
      ? "The invitation does not exist or is no longer valid."
      : null;
  useEffect(() => {
    if (rejection) returnToSignin(rejection);
  }, [rejection, returnToSignin]);
  if (rejection || !email) return null;
  if (isPending) {
    return (
      <AuthFrame title="Create your account." signup>
        <p role="status" className="text-center text-sm text-gray-500">
          Checking invitation…
        </p>
      </AuthFrame>
    );
  }
  return (
    <SignupForm
      key={token}
      email={email}
      token={token}
      signedIn={signedIn}
      returnToSignin={returnToSignin}
    />
  );
}

function SignupForm({ email, token, signedIn, returnToSignin }: SignupProps & { email: string }) {
  const [error, setError] = useState("");
  const form = useForm({
    defaultValues: { name: "", password: "" },
    onSubmit: async ({ value }) => {
      setError("");
      let accepted = false;
      try {
        await adminRequest("authentication/invitation/", "POST", {
          invitation: [{ ...value, name: value.name.trim(), token }],
        });
        accepted = true;
        await adminRequest("session/", "POST", { username: email, password: value.password });
        await signedIn(false);
      } catch (e) {
        if (
          accepted &&
          e instanceof AdminError &&
          (e.code === "2FA_NEW_DEVICE_DETECTED" || e.code === "2FA_TOKEN_REQUIRED")
        ) {
          location.hash = "/signin/verify";
          return;
        }
        const message = e instanceof Error ? e.message : "There was a problem on the server.";
        if (accepted) returnToSignin(message);
        else setError(message);
      }
    },
  });

  return (
    <AuthFrame title="Create your account." error={error} signup>
      <form
        noValidate
        className="grid gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          void form.handleSubmit();
        }}
      >
        <label className="grid gap-2 text-sm font-medium">
          Email address
          <Input
            className="staff-input h-10 bg-gray-100 text-gray-600"
            value={email}
            disabled
            readOnly
          />
        </label>
        {(["name", "password"] as const).map((name) => {
          const password = name === "password";
          const validate = ({ value }: { value: string }) =>
            password
              ? Array.from(value).length < 10
                ? "Password must be at least 10 characters long."
                : undefined
              : value.trim()
                ? undefined
                : "Enter a name.";
          return (
            <form.Field
              key={name}
              name={name}
              validators={{ onBlur: validate, onSubmit: validate }}
            >
              {(field) => {
                const validation = field.state.meta.errors[0];
                return (
                  <label className="grid gap-2 text-sm font-medium">
                    {password ? "Password" : "Full name"}
                    <Input
                      aria-describedby={validation ? "signup-" + name + "-error" : undefined}
                      aria-invalid={Boolean(validation)}
                      className="staff-input h-10 bg-white aria-invalid:border-red-500"
                      name={name}
                      type={password ? "password" : "text"}
                      autoComplete={password ? "new-password" : "name"}
                      placeholder={password ? "At least 10 characters" : "Jamie Larson"}
                      onBlur={field.handleBlur}
                      value={field.state.value}
                      onValueChange={(value) => {
                        setError("");
                        field.handleChange(value);
                      }}
                    />
                    {validation && (
                      <span id={"signup-" + name + "-error"} className="font-normal text-red-700">
                        {validation}
                      </span>
                    )}
                  </label>
                );
              }}
            </form.Field>
          );
        })}
        <form.Subscribe selector={(state) => state.isSubmitting}>
          {(pending) => (
            <Button
              type="submit"
              disabled={pending}
              className="mt-4 h-10 w-full rounded-full bg-[#ff1a75] text-sm font-semibold text-white hover:opacity-90 disabled:opacity-70"
            >
              {pending ? "Creating…" : "Create Account →"}
            </Button>
          )}
        </form.Subscribe>
      </form>
    </AuthFrame>
  );
}
