import { Button } from "@ui-sdk/react/button";
import { DialogBackdrop, DialogClose, DialogContent, DialogTitle } from "@ui-sdk/react/dialog";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs";
import {
  ChevronDown,
  ExternalLink,
  Laptop,
  SlidersHorizontal,
  Smartphone,
  TriangleAlert,
} from "lucide-react";
import { useEffect, useState, type ComponentProps } from "react";
import type { EditorialType, Post } from "./content";
import { EmailSubject, type SubjectEditor } from "./email-subject";
import {
  useDefaultEmailAddress,
  useEmailPreview,
  webPreviewUrl,
  type NewsletterOptions,
  type PreviewAudience,
  type WebPreviewAudience,
} from "./newsletter";
import { usePreviewNotice, type SetPreviewNotice } from "./preview-notice";
import { SendTestEmail } from "./send-test-email";
import { SharePreview } from "./share-preview";

type Device = "desktop" | "mobile";
const segmentControl = "flex shrink-0 gap-0.5 rounded-full bg-[#f0f1f2] p-1";
const segmentButton =
  "flex min-h-7 items-center justify-center rounded-full px-3 text-[13px] font-medium text-gray-600 hover:text-black data-selected:bg-white data-selected:text-black data-selected:shadow-xs aria-pressed:bg-white aria-pressed:text-black aria-pressed:shadow-xs";
const phone = "overflow-hidden rounded-3xl border-8 border-white outline outline-black/10";

function PreviewSelect(props: ComponentProps<"select">) {
  return (
    <div className="relative flex min-w-0 items-center">
      <select
        {...props}
        className="h-8 max-w-60 min-w-0 cursor-pointer appearance-none rounded-full border border-transparent bg-white pr-8 pl-3 text-[13px] font-medium text-ellipsis [field-sizing:content] hover:bg-[#f7f8f8] focus:border-black/40 focus:ring-2 focus:ring-black/5 focus:outline-none"
      />
      <ChevronDown
        aria-hidden
        size={14}
        className="pointer-events-none absolute right-2.5 text-black/45"
      />
    </div>
  );
}

export function PostPreview({
  type,
  url,
  post,
  newsletter,
  testEmail,
  subject,
  finalFocus,
  onClose,
  onPublish,
  publishOpen,
}: {
  type: EditorialType;
  url: string | null;
  post: Post | undefined;
  newsletter?: NewsletterOptions;
  testEmail?: string;
  subject?: SubjectEditor;
  finalFocus: () => HTMLElement | null;
  onClose: () => void;
  onPublish?: () => void;
  publishOpen: boolean;
}) {
  const [controlsOpen, setControlsOpen] = useState(false);
  const { notice, setNotice } = usePreviewNotice();
  const [format, setFormat] = useState<"web" | "email">("web");
  const [pickedAudience, setAudience] = useState<WebPreviewAudience>("free");
  function changeFormat(next: "web" | "email") {
    setFormat(next);
    // Email has no public visitor. Returning to Web keeps the free selection.
    if (next === "email") setAudience((current) => (current === "anonymous" ? "free" : current));
  }
  const preparationError = subject?.preparationError;
  useEffect(() => {
    if (preparationError) changeFormat("email");
  }, [preparationError]);
  const [device, setDevice] = useState<Device>("desktop");
  const [pickedTier, setPickedTier] = useState<string>();
  const showEmail = format === "email" && Boolean(newsletter);
  const paidEnabled = newsletter?.settings.data?.paid === true;
  const audience = paidEnabled || pickedAudience === "anonymous" ? pickedAudience : "free";
  const tier = pickedTier
    ? newsletter?.tiers.find(({ slug }) => slug === pickedTier)
    : newsletter?.tiers[0];
  const canShowTier = Boolean(newsletter?.tiers.length);
  const showPhone = device === "mobile";
  const articleUrl = newsletter ? webPreviewUrl(url, audience, tier?.slug) : url;

  return (
    <>
      <DialogBackdrop className="fixed inset-0 z-30 bg-black/45" />
      <DialogContent
        data-testid="post-preview-modal"
        finalFocus={finalFocus}
        className="fixed inset-0 z-40 h-dvh max-h-none w-full max-w-none overflow-hidden bg-white p-0"
      >
        <Tabs
          value={showEmail ? "email" : "web"}
          onValueChange={(value) => {
            if (value === "web" || value === "email") changeFormat(value);
          }}
          className="flex h-full flex-col"
        >
          <header className="relative flex min-h-16 shrink-0 flex-wrap items-center gap-x-2 gap-y-2 border-b border-black/10 bg-white px-4 py-3 sm:gap-x-4">
            <DialogTitle
              className={
                newsletter && url
                  ? "sr-only text-[15px] font-semibold lg:not-sr-only"
                  : "text-[15px] font-semibold"
              }
            >
              Preview
            </DialogTitle>
            {newsletter && url && (
              <div className="flex min-w-0 flex-wrap items-center gap-1 sm:gap-2 lg:flex-1 lg:justify-center lg:pl-20">
                <TabsList aria-label="Preview format" className={segmentControl}>
                  <TabsTab value="web" className={segmentButton}>
                    Web
                  </TabsTab>
                  <TabsTab value="email" className={segmentButton}>
                    Email
                  </TabsTab>
                </TabsList>
                <Button
                  type="button"
                  className="rounded-full p-2 hover:bg-gray-100 md:hidden"
                  aria-expanded={controlsOpen}
                  aria-label="Preview options"
                  onClick={() => setControlsOpen(!controlsOpen)}
                >
                  <SlidersHorizontal aria-hidden size={16} />
                </Button>
                <div
                  className={`${controlsOpen ? "flex" : "hidden"} absolute inset-x-0 top-full z-10 flex-wrap items-center gap-2 border-b border-black/10 bg-white px-4 py-3 shadow-sm md:static md:flex md:flex-nowrap md:border-none md:p-0 md:shadow-none`}
                >
                  <div role="group" aria-label="Preview device" className={segmentControl}>
                    <Button
                      type="button"
                      className={segmentButton}
                      aria-label="Desktop"
                      aria-pressed={!showPhone}
                      onClick={() => setDevice("desktop")}
                    >
                      <Laptop size={16} aria-hidden />
                    </Button>
                    <Button
                      type="button"
                      className={segmentButton}
                      aria-label="Mobile"
                      aria-pressed={showPhone}
                      onClick={() => setDevice("mobile")}
                    >
                      <Smartphone size={16} aria-hidden />
                    </Button>
                  </div>
                  {(!showEmail || paidEnabled) && (
                    <>
                      <PreviewSelect
                        aria-label="Preview as"
                        value={audience}
                        onChange={(event) =>
                          setAudience(event.currentTarget.value as WebPreviewAudience)
                        }
                      >
                        {!showEmail && <option value="anonymous">Public visitor</option>}
                        <option value="free">Free member</option>
                        {paidEnabled && <option value="paid">Paid member</option>}
                        {paidEnabled && (canShowTier || audience === "tier") && (
                          <option value="tier">Specific tier</option>
                        )}
                      </PreviewSelect>
                      {canShowTier && audience === "tier" && (
                        <PreviewSelect
                          aria-label="Tier"
                          title={tier?.name}
                          value={tier?.slug ?? ""}
                          onChange={(event) => setPickedTier(event.currentTarget.value)}
                        >
                          {!tier && (
                            <option value="" disabled>
                              Choose a tier
                            </option>
                          )}
                          {[true, false].map((active) => {
                            const group = newsletter.tiers.filter((item) => item.active === active);
                            return group.length ? (
                              <optgroup
                                key={String(active)}
                                label={active ? "Active tiers" : "Archived tiers"}
                              >
                                {group.map((item) => (
                                  <option key={item.id} value={item.slug}>
                                    {item.name}
                                  </option>
                                ))}
                              </optgroup>
                            ) : null;
                          })}
                        </PreviewSelect>
                      )}
                    </>
                  )}
                </div>
              </div>
            )}
            <div
              className={`ml-auto flex shrink-0 items-center gap-2 ${newsletter ? "min-[390px]:gap-4" : "sm:gap-4"}`}
            >
              {newsletter && (
                <SharePreview url={preparationError ? null : articleUrl} setNotice={setNotice} />
              )}
              {url && !newsletter && !preparationError && (
                <a
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-full p-2 hover:bg-gray-100"
                  aria-label="Open preview in new tab"
                >
                  <ExternalLink aria-hidden size={16} />
                </a>
              )}
              <DialogClose
                type="button"
                aria-label={type === "page" ? "Close" : "Close preview"}
                className="rounded-full px-2 py-1.5 text-[13px] font-medium hover:bg-gray-100"
              >
                Close
              </DialogClose>
              {onPublish && (
                <Button
                  type="button"
                  className="rounded-full bg-[#15171a] px-4 py-1.5 text-[13px] font-semibold text-white disabled:opacity-50"
                  disabled={!url}
                  onClick={() => {
                    if (subject?.invalid || preparationError) changeFormat("email");
                    else onPublish();
                  }}
                >
                  {publishOpen ? "Back to publishing" : "Publish"}
                </Button>
              )}
            </div>
          </header>
          {preparationError && subject ? (
            <div className="flex grow items-center justify-center overflow-y-auto bg-[#f7f8f9] p-6">
              <div
                className="w-80 max-w-full text-center text-[13px] leading-[18px]"
                data-testid="post-preview-save-failed"
              >
                <TriangleAlert size={16} aria-hidden className="mx-auto mb-7 text-gray-500" />
                <h2 className="mb-1 text-sm font-medium">Couldn’t preview this post</h2>
                <p role="alert" className="text-gray-500">
                  {preparationError}
                </p>
                <div className="my-3 text-left">
                  <span className="mb-1 block text-gray-500">Email subject</span>
                  <EmailSubject editor={subject} />
                </div>
                <Button type="button" className="staff-button-outline" onClick={subject.commit}>
                  Retry
                </Button>
              </div>
            </div>
          ) : !url ? (
            <p data-testid="post-preview-unavailable" className="m-auto p-4 text-sm text-gray-600">
              A {type} gets its preview link the first time it is saved.
            </p>
          ) : (
            <>
              <TabsPanel value="web" className="min-h-0 flex-1">
                <div
                  data-testid="post-preview-browser"
                  className={
                    showPhone ? "flex h-full justify-center bg-[#f1f2f3] p-3 sm:p-6" : "h-full"
                  }
                >
                  {articleUrl ? (
                    <iframe
                      data-testid="post-preview-browser-frame"
                      title={`${type} preview`}
                      src={articleUrl}
                      sandbox="allow-same-origin"
                      className={
                        showPhone
                          ? `h-full w-full max-w-[396px] bg-white ${phone}`
                          : "h-full w-full border-0"
                      }
                      onLoad={(event) => {
                        event.currentTarget.contentWindow?.addEventListener("keydown", (key) => {
                          if (key.key === "Escape") onClose();
                        });
                      }}
                    />
                  ) : (
                    <p role="status" className="m-auto p-4 text-sm text-gray-600">
                      Choose a tier to preview this post.
                    </p>
                  )}
                </div>
              </TabsPanel>
              {newsletter && (
                <TabsPanel
                  value="email"
                  className="min-h-0 flex-1 bg-[#f7f8f9] p-4 min-[380px]:p-6"
                >
                  {showEmail && (
                    <EmailPreview
                      post={post}
                      newsletter={newsletter}
                      testEmail={testEmail}
                      setNotice={setNotice}
                      subject={subject}
                      audience={audience === "anonymous" ? "free" : audience}
                      tier={audience === "tier" ? tier : undefined}
                      mobile={showPhone}
                    />
                  )}
                </TabsPanel>
              )}
            </>
          )}
        </Tabs>
        {notice}
      </DialogContent>
    </>
  );
}

function EmailPreview({
  post,
  newsletter,
  testEmail,
  setNotice,
  subject,
  audience,
  tier,
  mobile,
}: {
  post: Post | undefined;
  newsletter: NewsletterOptions;
  testEmail?: string;
  setNotice: SetPreviewNotice;
  subject?: SubjectEditor;
  audience: PreviewAudience;
  tier: NewsletterOptions["tiers"][number] | undefined;
  mobile: boolean;
}) {
  const { directory, newsletters, selected, choose, tierDirectory } = newsletter;
  const { data: defaultSender, isPending: loadingSender } = useDefaultEmailAddress();
  const sender = selected?.sender_email || defaultSender;
  const tierError = audience === "tier" && tierDirectory.isError;
  const pendingTier = audience === "tier" && !tier && tierDirectory.isPending;
  const preview = useEmailPreview(
    post,
    selected,
    audience,
    tier?.slug,
    !directory.isFetching && !directory.isError && !tierError,
  );
  const previewError = directory.isError
    ? { message: "Couldn’t load newsletters", retry: directory.refetch }
    : tierError
      ? { message: "Couldn’t load tiers", retry: tierDirectory.refetch }
      : preview.isError
        ? { message: "Couldn’t load the email preview", retry: preview.refetch }
        : undefined;

  return (
    <section
      style={{ boxShadow: "0 18px 38px -10px rgb(0 0 0 / 25%), 0 5px 12px rgb(0 0 0 / 5%)" }}
      data-testid="post-preview-email"
      aria-label="Email preview"
      className={`mx-auto flex h-full w-full flex-col overflow-hidden bg-white ${mobile ? `max-w-[396px] ${phone}` : "max-w-[720px] rounded-xl"}`}
    >
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 border-b border-black/10 p-4 text-sm">
        <span className="text-[13px] text-gray-500">From</span>
        <div className="flex min-w-0 items-center justify-between gap-5">
          {selected && newsletters.length > 1 && !loadingSender ? (
            <select
              aria-label="Newsletter"
              className="h-7 min-w-0 max-w-full truncate rounded-lg border border-black/10 bg-white px-2 text-sm"
              title={sender ? `${selected.name} <${sender}>` : selected.name}
              value={selected.slug}
              onChange={(event) => choose(event.currentTarget.value)}
            >
              {newsletters.map((item) => {
                const address = item.sender_email || defaultSender;
                return (
                  <option value={item.slug} key={item.id}>
                    {item.name}
                    {address ? ` <${address}>` : ""}
                  </option>
                );
              })}
            </select>
          ) : (
            <p data-testid="post-preview-email-from" className="truncate">
              {selected?.name} {sender && <span className="text-gray-500">&lt;{sender}&gt;</span>}
            </p>
          )}
          {post && testEmail && (
            <SendTestEmail
              postId={post.id}
              defaultAddress={testEmail}
              setNotice={setNotice}
              deliveryEnabled={newsletter.deliveryEnabled}
              newsletter={selected?.slug}
              audience={audience}
              tier={tier}
              disabled={
                subject?.pending ||
                directory.isFetching ||
                !!previewError ||
                !preview.data ||
                preview.isFetching ||
                (audience === "tier" && (!tier || tierDirectory.isFetching))
              }
            />
          )}
        </div>
        <span className="self-start text-[13px] leading-7 text-gray-500">Subject</span>
        {subject && !mobile ? (
          <EmailSubject editor={subject} />
        ) : (
          <p data-testid="post-preview-email-subject" className="min-w-0 truncate">
            {subject
              ? subject.value || subject.fallback
              : previewError
                ? null
                : preview.data?.subject}
          </p>
        )}
      </div>
      {directory.isFetching || pendingTier || preview.isFetching ? (
        <p role="status" className="m-auto p-4 text-sm text-gray-600">
          Loading email preview…
        </p>
      ) : previewError ? (
        <div
          role="alert"
          className="m-auto p-4 text-center text-sm text-gray-700"
          data-testid={directory.isError ? "post-preview-newsletters-error" : undefined}
        >
          <p>{previewError.message}</p>
          <Button
            type="button"
            className="staff-button-outline mt-3"
            onClick={() => void previewError.retry()}
          >
            Retry
          </Button>
        </div>
      ) : !selected ? (
        <p role="status" className="m-auto p-4 text-sm text-gray-600">
          No active newsletters.
        </p>
      ) : audience === "tier" && !tier ? (
        <p role="status" className="m-auto p-4 text-sm text-gray-600">
          Choose a tier to preview its email.
        </p>
      ) : (
        preview.data && (
          <iframe
            data-testid="post-preview-email-frame"
            title="Email preview"
            srcDoc={preview.data.html}
            sandbox="allow-popups allow-popups-to-escape-sandbox"
            referrerPolicy="no-referrer"
            className="min-h-0 grow border-0"
          />
        )
      )}
    </section>
  );
}
