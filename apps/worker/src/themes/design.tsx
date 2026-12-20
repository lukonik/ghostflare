import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import { Monitor, Smartphone } from "lucide-react";
import { useEffect, useLayoutEffect, useState, type RefObject } from "react";
import { adminRequest, getAdmin } from "../admin/api";
import { useSettingsSaveShortcut } from "../admin/navigation-settings";
import { isVisible, type CustomThemeSetting, type SourceSettings } from "./settings";

const endpoint = "custom_theme_settings/";
type ResponseBody = { custom_theme_settings: CustomThemeSetting[] };

function Preview({ values }: { values: SourceSettings }) {
  const [mobile, setMobile] = useState(false);
  const [html, setHtml] = useState<string>();
  const [error, setError] = useState(false);
  const body = JSON.stringify(values);
  useEffect(() => {
    let current = true;
    const timer = setTimeout(() => {
      void adminRequest("themes/source/preview/", "POST", JSON.parse(body)).then(
        (page) => {
          if (current) {
            setError(false);
            // Keep the document scrollable while disabling its links and forms.
            setHtml(page.replace("<body ", "<body inert "));
          }
        },
        () => {
          if (current) setError(true);
        },
      );
    }, 250);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [body]);
  return (
    <section
      aria-label="Homepage preview"
      className="flex min-w-0 flex-1 flex-col items-center bg-[#f4f5f6] px-4 pb-5 lg:px-8"
    >
      <div className="my-4 flex gap-1 rounded-lg bg-white p-1">
        {(
          [
            ["Desktop", Monitor],
            ["Mobile", Smartphone],
          ] as const
        ).map(([name, Icon]) => (
          <Button
            key={name}
            aria-label={name}
            aria-pressed={mobile === (name === "Mobile")}
            onClick={() => setMobile(name === "Mobile")}
            className="rounded-md p-2 text-gray-500 aria-pressed:bg-gray-100 aria-pressed:text-black"
          >
            <Icon size={17} />
          </Button>
        ))}
      </div>
      {error ? (
        <p role="alert">Could not load the preview.</p>
      ) : html ? (
        <iframe
          title="Source preview"
          sandbox="allow-same-origin"
          srcDoc={html}
          className="min-h-[540px] w-full flex-1 rounded-md bg-white shadow-sm"
          style={{ maxWidth: mobile ? 390 : undefined }}
        />
      ) : (
        <p>Loading preview…</p>
      )}
    </section>
  );
}

export function SourceDesign({
  staffId,
  beforeLeave,
}: {
  staffId: string;
  beforeLeave: RefObject<((next: string) => boolean) | null>;
}) {
  const client = useQueryClient();
  const queryKey = ["admin", "source", staffId];
  const query = useQuery({
    queryKey,
    queryFn: () => getAdmin<ResponseBody>(endpoint),
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const [draft, setDraft] = useState<Partial<SourceSettings>>({});
  const rows = query.data?.custom_theme_settings ?? [];
  const values = {
    ...Object.fromEntries(rows.map((row) => [row.key, row.value])),
    ...draft,
  } as SourceSettings;
  const changes = rows
    .filter(({ key, value }) => values[key] !== value)
    .map(({ key }) => ({ key, value: values[key] }));
  const dirty = changes.length > 0;
  const save = useMutation({
    mutationFn: async () =>
      JSON.parse(
        await adminRequest(endpoint, "PUT", { custom_theme_settings: changes }),
      ) as ResponseBody,
    onSuccess: (data) => {
      client.setQueryData(queryKey, data);
      setDraft({});
    },
  });
  useSettingsSaveShortcut(true, () => {
    if (dirty && !save.isPending) save.mutate();
  });
  useLayoutEffect(() => {
    beforeLeave.current = () =>
      !save.isPending && (!dirty || window.confirm("Discard your unsaved theme changes?"));
    const guard = (event: BeforeUnloadEvent) => {
      if (dirty) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", guard);
    return () => {
      beforeLeave.current = null;
      window.removeEventListener("beforeunload", guard);
    };
  }, [beforeLeave, dirty, save.isPending]);

  function control(row: CustomThemeSetting) {
    const { key, type, options, description } = row;
    if (!isVisible(key, values)) return null;
    const label = key[0].toUpperCase() + key.slice(1).replaceAll("_", " ");
    const update = (value: string | boolean) => {
      save.reset();
      setDraft({ ...draft, [key]: value });
    };
    const field =
      "mt-2 block w-full rounded-md border border-gray-200 bg-white px-3 py-2 text-[15px]";
    return (
      <div key={key} className="py-3">
        <label
          className={
            type === "boolean" || type === "color"
              ? "flex items-center justify-between gap-3"
              : "block"
          }
        >
          <span className="text-sm font-medium">{label}</span>
          {type === "boolean" ? (
            <input
              type="checkbox"
              className="size-4 accent-emerald-600"
              checked={!!values[key]}
              onChange={(event) => update(event.target.checked)}
            />
          ) : type === "select" ? (
            <select
              data-testid={"setting-select-" + key}
              className={field}
              value={String(values[key])}
              onChange={(event) => update(event.target.value)}
            >
              {options?.map((option) => (
                <option key={option}>{option}</option>
              ))}
            </select>
          ) : (
            <input
              type={type}
              className={type === "color" ? "h-8 w-12 cursor-pointer" : field}
              value={String(values[key] ?? "")}
              onChange={(event) => update(event.target.value)}
            />
          )}
        </label>
        {description && <p className="mt-1 text-xs leading-relaxed text-gray-500">{description}</p>}
      </div>
    );
  }

  return (
    <main className="flex min-h-dvh flex-col bg-white md:h-dvh">
      <header className="flex items-center justify-between gap-3 border-b border-gray-200 px-5 py-4">
        <h1 className="text-xl font-bold tracking-tight">Design &amp; branding</h1>
        <div className="flex items-center gap-4 text-sm font-medium">
          {save.isSuccess && (
            <span role="status" className="text-emerald-700">
              Saved
            </span>
          )}
          <a href="#/settings">Close</a>
          <Button
            className="staff-button-primary publication-save"
            disabled={!dirty || save.isPending}
            onClick={() => save.mutate()}
          >
            {save.isPending ? "Saving…" : "Save"}
          </Button>
        </div>
      </header>
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <div className="px-6 pb-8 md:w-[360px] md:overflow-auto">
          <div className="flex items-center justify-between py-5">
            <h2 className="text-lg font-semibold">Theme</h2>
            <a
              className="text-sm font-medium text-emerald-700"
              href="#/settings/design/change-theme"
            >
              Change theme
            </a>
          </div>
          {query.isPending && <p>Loading settings…</p>}
          {query.error && <p role="alert">{query.error.message}</p>}
          {query.data && !rows.length && <p>This theme has no custom settings.</p>}
          {save.error && (
            <p role="alert" className="sticky top-0 bg-white py-3 text-red-700">
              {save.error.message}
            </p>
          )}
          {rows.length > 0 &&
            (
              [
                ["Site-wide", undefined],
                ["Homepage", "homepage"],
                ["Post", "post"],
              ] as const
            ).map(([label, group]) => (
              <fieldset disabled={save.isPending} className="mb-6" key={label}>
                <legend className="w-full border-b border-gray-200 pb-2 text-sm font-semibold">
                  {label}
                </legend>
                {rows.filter((row) => row.group === group).map(control)}
              </fieldset>
            ))}
        </div>
        {!!rows.length && <Preview values={values} />}
      </div>
    </main>
  );
}
