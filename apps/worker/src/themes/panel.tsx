import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { adminRequest, getAdmin } from "../admin/api";

interface Theme {
  name: string;
  active: boolean;
  package: { version: string };
}

const action = "rounded-md bg-black text-white px-4 py-2 font-medium disabled:opacity-50";
const queryKey = ["themes"];

export function ThemePanel() {
  const client = useQueryClient();
  const { data, isError } = useQuery({
    queryKey,
    queryFn: () => getAdmin<{ themes: Theme[] }>("themes/"),
  });
  const [choose, setChoose] = useState(false);
  const [pending, setPending] = useState<File>();
  const mutation = useMutation({
    mutationFn: async (input: File | string) => {
      if (typeof input === "string") {
        await adminRequest("themes/" + input + "/activate/", "PUT");
        return;
      }
      const form = new FormData();
      form.append("file", input);
      const result = await adminRequest("themes/upload/", "POST", form);
      return JSON.parse(result).themes[0] as Theme;
    },
    onSuccess: () => client.invalidateQueries({ queryKey }),
  });

  function select(file: File) {
    setChoose(false);
    if (data?.themes.some((t) => t.name + ".zip" === file.name.toLowerCase())) setPending(file);
    else mutation.mutate(file);
  }

  const uploaded = mutation.data;
  return (
    <main className="flex-1 p-10 max-w-4xl">
      <header className="flex items-center justify-between gap-5">
        <h1 className="font-bold text-4xl tracking-tight">Themes</h1>
        <button
          className={action}
          disabled={!data || mutation.isPending || !!pending}
          onClick={() => {
            mutation.reset();
            setChoose(true);
          }}
        >
          Upload theme
        </button>
      </header>
      {choose && (
        <section className="my-6 p-6 rounded-lg border border-dashed border-gray-300">
          <label htmlFor="theme-upload" className="block font-semibold mb-2">
            Choose a Liquid theme ZIP
          </label>
          <p className="text-sm text-gray-600 mb-4">
            Include package.json, index.liquid and post.liquid at the top level. You can also
            include page.liquid and put shared templates in layouts/ and partials/.
          </p>
          <input
            id="theme-upload"
            type="file"
            accept=".zip,application/zip"
            onChange={(e) => {
              const file = e.currentTarget.files?.[0];
              if (file) select(file);
            }}
          />
          <button onClick={() => setChoose(false)}>Cancel</button>
        </section>
      )}
      {pending && (
        <section className="my-6 space-x-4">
          <p className="mb-3">{pending.name} already exists. Do you want to overwrite it?</p>
          <button
            className={action}
            onClick={() => {
              setPending(undefined);
              mutation.mutate(pending);
            }}
          >
            Overwrite
          </button>
          <button onClick={() => setPending(undefined)}>Cancel</button>
        </section>
      )}
      {isError && <p role="alert">Could not load installed themes.</p>}
      {mutation.error && (
        <p role="alert" className="my-6 text-red-700">
          {mutation.variables instanceof File && (
            <strong className="block">Theme not uploaded</strong>
          )}
          {mutation.error.message}
        </p>
      )}
      {uploaded && !uploaded.active && (
        <section className="my-6 space-x-4">
          <p className="mb-3">
            {uploaded.name} was uploaded successfully. Do you want to activate it?
          </p>
          <button className={action} onClick={() => mutation.mutate(uploaded.name)}>
            Activate theme
          </button>
          <button onClick={() => mutation.reset()}>Close</button>
        </section>
      )}
      {mutation.isSuccess && (!uploaded || uploaded.active) && (
        <p role="status" className="mt-6">
          It’s live!{" "}
          <a href="/" className="underline">
            Take a look
          </a>
        </p>
      )}
      <h2 className="mt-10 mb-4 font-semibold text-xl">Installed themes</h2>
      {!data?.themes.length && data && <p>No uploaded themes yet.</p>}
      <ul>
        {data?.themes.map((theme) => (
          <li
            key={theme.name}
            className="flex items-center justify-between gap-4 border-t border-gray-200 py-4"
          >
            <strong>{theme.name}</strong>
            <span className="mr-auto text-gray-600">{theme.package.version}</span>
            {theme.active ? (
              <>
                {theme.name === "source" && (
                  <a className="publication-action" href="#/settings/design/edit">
                    Customize
                  </a>
                )}
                <span className="font-semibold text-emerald-700">Active</span>
              </>
            ) : (
              <button
                className="font-semibold"
                disabled={mutation.isPending || !!pending}
                onClick={() => mutation.mutate(theme.name)}
              >
                Activate
              </button>
            )}
          </li>
        ))}
      </ul>
    </main>
  );
}
