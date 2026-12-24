import type { APIRequestContext, APIResponse } from "playwright";
import { assert, expect, test } from "vitest";
import { content } from "../../database/test/content";
import { fixture } from "../fixture";
import type { AdminPost } from "../admin-client-helpers";
import { admin, type MailPublication, withMemberPublication, worker } from "../member-helpers";
import {
  buttonAudiences,
  newsletterButtons,
  paidButton,
  removeButtonEmail,
} from "../newsletter-buttons";
import { newsletterImages, imageCards, checkNewsletterImages } from "../newsletter-images";
import { checkCalloutEmail, newsletterCallouts } from "../newsletter-callouts";
import { newsletterAudio, audioCards, checkNewsletterAudio } from "../newsletter-audio";
import { newsletterFiles, fileCards, checkNewsletterFiles } from "../newsletter-files";
import { newsletterVideo, videoCards, checkNewsletterVideo } from "../newsletter-video";
import type { BulkAttempt } from "../staff-mail";

const changed = import.meta.env.MODE === "changed";
const opening = "The pier opens at noon.";
const note = "Bring this message to the counter.";
const offer = "The cabin upgrade is available.";
const free = "walkup@example.test";
const comped = "cabin@example.test";

async function checked(response: APIResponse, status = 200) {
  expect(response.status(), new URL(response.url()).pathname).toBe(status);
  return response.json();
}

type Delivery = {
  paid: boolean;
  postId: string;
  postUrl: string;
  html: string;
  article: string;
  buttons: { text: string | null; href: string }[];
  callouts: string[];
  plaintext: string;
  preheader: string;
};

type Send = (
  title: string,
  blocks: object[],
  visibility?: "public" | "paid",
  edit?: (api: APIRequestContext, draft: AdminPost) => Promise<AdminPost>,
) => Promise<Delivery[]>;

async function withDeliveries(
  run: (send: Send, site: Pick<MailPublication, "origin" | "read" | "page">) => Promise<void>,
  compedName?: string,
) {
  await withMemberPublication(
    async ({ page, password, mailUrl, origin, read }) => {
      const api = page.request;
      const session = await api.post(admin + "session/", {
        data: { username: fixture.email, password },
      });
      expect(session.status()).toBe(201);
      const {
        newsletters: [newsletter],
      } = await checked(await api.get(admin + "newsletters/"));
      const {
        tiers: [tier],
      } = await checked(
        await api.post(admin + "tiers/", {
          data: {
            tiers: [{ name: "Cabin", monthly_price: 800, yearly_price: 8000, currency: "usd" }],
          },
        }),
        201,
      );
      for (const email of [free, comped, "ashore@example.test"]) {
        const newsletters = email === "ashore@example.test" ? [] : [{ id: newsletter.id }];
        const name = email === comped ? compedName : undefined;
        const {
          members: [member],
        } = await checked(
          await api.post(admin + "members/", { data: { members: [{ email, name, newsletters }] } }),
          201,
        );
        if (email === comped) {
          const {
            members: [updated],
          } = await checked(
            await api.put(admin + "members/" + member.id + "/", {
              data: { members: [{ email, tiers: [{ id: tier.id }] }] },
            }),
          );
          expect(updated.status).toBe("comped");
        }
      }

      const mailbox = new URL("/bulk-mail/attempts/", mailUrl);
      let count = 0;
      const send: Send = async (title, blocks, visibility = "public", edit) => {
        const { root } = JSON.parse(content(opening).lexical);
        root.children.push({ type: "email", version: 1, html: `<p>${note}</p>` });
        root.children.push(...blocks);
        const {
          posts: [created],
        } = await checked(
          await api.post(admin + "posts/", {
            data: { posts: [{ title, lexical: JSON.stringify({ root }) }] },
          }),
          201,
        );
        const draft = edit ? await edit(api, created) : created;
        const {
          posts: [published],
        } = await checked(
          await api.put(admin + "posts/" + draft.id + "/", {
            params: { newsletter: newsletter.slug, email_segment: "all" },
            data: {
              posts: [
                {
                  status: "published",
                  updated_at: draft.updated_at,
                  visibility,
                },
              ],
            },
          }),
        );
        assert(published.email?.id);
        await expect
          .poll(
            async () => {
              const { email_statuses } = await checked(
                await api.get(admin + "emails/" + published.email.id + "/status/"),
              );
              return email_statuses[0].sending;
            },
            { timeout: 15_000 },
          )
          .toMatchObject({ status: "submitted", progress: { completed: 2, total: 2 } });
        const response = await fetch(mailbox);
        expect(response.status).toBe(200);
        const { attempts }: { attempts: BulkAttempt[] } = await response.json();
        const sent = attempts.slice(count);
        count += 2;
        expect(attempts).toHaveLength(count);
        expect(sent.map(({ to }) => to).sort()).toEqual([comped, free]);
        const messages: Delivery[] = [];
        for (const { to, subject, outcome, html, plaintext } of sent) {
          expect(outcome).toBe("accepted");
          expect(subject).toBe(title);
          const { preheader, article, buttons, callouts } = await page.evaluate((source) => {
            const document = new DOMParser().parseFromString(source, "text/html");
            const body = document.querySelector('[data-testid="email-preview-content"]');
            return {
              preheader: document.querySelector(".preheader")?.textContent,
              article: body?.textContent,
              callouts: Array.from(
                body?.querySelectorAll<HTMLAnchorElement>(".kg-callout-card a[href]") ?? [],
                (a) => a.href,
              ),
              buttons: Array.from(
                body?.querySelectorAll<HTMLAnchorElement>(".kg-button-card a[href]") ?? [],
                (a) => ({ text: a.textContent, href: a.href }),
              ),
            };
          }, html);
          assert(article && preheader);
          messages.push({
            paid: to === comped,
            postId: published.id,
            postUrl: origin + "/" + published.slug + "/",
            html,
            article,
            buttons,
            callouts,
            plaintext,
            preheader,
          });
        }
        return messages;
      };
      await run(send, { origin, read, page });
    },
    { port: 37300, acceptBulk: true, complimentaryTiers: true },
  );
}

test("delivered video newsletters track clip, article and caption links separately", async () => {
  await withDeliveries(async (send, { page, origin, read }) => {
    const clips = await newsletterVideo(page.request, origin);
    const sent = await send(
      "Ferry services",
      clips.map(({ node }) => node),
    );
    // The first and last mailed posters can play on the site as a guest.
    const article = await read(new URL(sent[0].postUrl).pathname);
    expect(article.status).toBe(200);
    const html = await article.text();
    const [guests, , , , everyone] = clips;
    for (const clip of clips) {
      const visible = clip === guests || clip === everyone;
      for (const marker of [clip.node.src, clip.node.thumbnailSrc, clip.link])
        expect
          .soft(html.includes(new URL(marker).pathname), "guest article " + clip.title)
          .toBe(visible);
    }
    for (const message of sent) {
      const status = message.paid ? "paid" : "free";
      const cards = await page.evaluate(videoCards, message.html);
      const links = checkNewsletterVideo(
        clips,
        status,
        opening + "\n\n" + note,
        message.postUrl,
        message,
        cards,
      );
      for (const { title, destination, caption, preview, link } of links) {
        for (const [href, target] of [
          [preview, destination],
          [link, caption],
        ] as const) {
          const url = new URL(href);
          assert(
            url.origin === origin && url.pathname.startsWith("/r/"),
            "Expected a local video link",
          );
          const redirect = await read(url.pathname + url.search);
          expect(redirect.status).toBe(302);
          const expected = new URL(target);
          expected.searchParams.set("ref", "ferry-journal-newsletter");
          expected.searchParams.set("attribution_id", message.postId);
          expected.searchParams.set("attribution_type", "post");
          const location = redirect.headers.get("location");
          const actual =
            changed && message.paid && target === clips[1].node.src ? message.postUrl : location;
          expect.soft(actual, status + " " + title + " video destination").toBe(expected.href);
        }
      }
    }
  });
});

test("delivered audio newsletters track recording and public article links separately", async () => {
  await withDeliveries(async (send, { page, origin, read }) => {
    const recordings = await newsletterAudio(page.request, origin);
    for (const message of await send("Soundings", recordings)) {
      const status = message.paid ? "paid" : "free";
      const cards = await page.evaluate(audioCards, message.html);
      const links = checkNewsletterAudio(
        recordings,
        status,
        opening + "\n\n" + note,
        message.postUrl,
        message,
        cards,
      );
      for (const { hrefs, destination } of links) {
        expect(new Set(hrefs).size, status + " distinct player links").toBe(5);
        for (const href of hrefs) {
          const url = new URL(href);
          assert(
            url.origin === origin && url.pathname.startsWith("/r/"),
            "Expected a local recording link",
          );
          const redirect = await read(url.pathname + url.search);
          expect(redirect.status).toBe(302);
          const expected = new URL(destination);
          expected.searchParams.set("ref", "ferry-journal-newsletter");
          expected.searchParams.set("attribution_id", message.postId);
          expected.searchParams.set("attribution_type", "post");
          const location = redirect.headers.get("location");
          const actual =
            changed && message.paid && href === hrefs[4] && destination !== message.postUrl
              ? message.postUrl
              : location;
          expect.soft(actual, status + " audio destination").toBe(expected.href);
        }
      }
    }
  });
});

test("delivered file newsletters track downloads and the public article separately", async () => {
  await withDeliveries(async (send, { page, origin, read }) => {
    const files = await newsletterFiles(page.request, origin);
    for (const message of await send("Charts", files)) {
      const status = message.paid ? "paid" : "free";
      const cards = await page.evaluate(fileCards, message.html);
      const links = checkNewsletterFiles(
        files,
        status,
        opening + "\n\n" + note,
        message.postUrl,
        message,
        cards,
      );
      for (const { hrefs, destination } of links) {
        for (const href of hrefs) {
          const url = new URL(href);
          assert(
            url.origin === origin && url.pathname.startsWith("/r/"),
            "Expected a local file link",
          );
          const redirect = await read(url.pathname + url.search);
          expect(redirect.status).toBe(302);
          const expected = new URL(destination);
          expected.searchParams.set("ref", "ferry-journal-newsletter");
          expected.searchParams.set("attribution_id", message.postId);
          expected.searchParams.set("attribution_type", "post");
          const location = redirect.headers.get("location");
          const actual =
            changed && !message.paid && destination !== message.postUrl
              ? message.postUrl
              : location;
          expect.soft(actual, status + " file destination").toBe(expected.href);
        }
      }
    }
  });
});

test("delivered image newsletters track only each recipient’s visible images", async () => {
  await withDeliveries(async (send, { page, origin, read }) => {
    const images = await newsletterImages(page.request);
    for (const message of await send("Ferries", images)) {
      const status = message.paid ? "paid" : "free";
      const cards = await page.evaluate(imageCards, message.html);
      const links = checkNewsletterImages(images, status, opening + "\n\n" + note, message, cards);
      for (const { link, destination } of links) {
        assert(link);
        const url = new URL(link);
        assert(
          url.origin === origin && url.pathname.startsWith("/r/"),
          "Expected a local image link",
        );
        const redirect = await read(url.pathname + url.search);
        expect(redirect.status).toBe(302);
        const location = redirect.headers.get("location");
        expect
          .soft(changed && message.paid ? null : location, status + " image destination")
          .toBe(destination + "?ref=" + new URL(origin).hostname);
      }
    }
  });
});

test("delivered callout newsletters track only the recipient's email links", async () => {
  await withDeliveries(async (send, { origin, read }) => {
    const sent = await send("Crossing plans", newsletterCallouts);
    const intro = opening + "\n\n" + note;
    for (const message of sent) {
      const status = message.paid ? "paid" : "free";
      const visible = checkCalloutEmail(status, intro, message);
      expect(message.callouts, status + " tracked links").toHaveLength(visible.length);
      expect.soft(message.plaintext, status + " opening").toContain(intro);
      for (const [index, card] of visible.entries()) {
        const url = new URL(message.callouts[index]);
        assert(url.origin === origin && url.pathname.startsWith("/r/"), "Expected a local link");
        expect
          .soft(message.plaintext, status + " " + card.label)
          .toContain(card.label + " Directions [" + url.href + "]");
        const redirect = await read(url.pathname + url.search);
        expect(redirect.status, status + " redirect").toBe(302);
        const destination = redirect.headers.get("location");
        const observed = changed && message.paid && !index ? null : destination;
        expect
          .soft(observed, status + " " + card.label + " destination")
          .toBe(card.url + "?ref=" + new URL(origin).hostname);
      }
    }
  });
});

test.each([
  { audience: "Free", webSegment: "status:free", emailSegment: "status:-free", recipient: "paid" },
  { audience: "Paid", webSegment: "status:-free", emailSegment: "status:free", recipient: "free" },
])(
  "$audience web buttons use their own email audience in delivered newsletters",
  async ({ webSegment, emailSegment, recipient }) => {
    await withDeliveries(async (send, { origin, read }) => {
      const everyone = "status:free,status:-free";
      const web = { nonMember: false, memberSegment: webSegment };
      const buttonText = "Reserve a berth";
      const buttonUrl = "https://example.test/berths/";
      const link = buttonText + " [" + buttonUrl + "]";
      for (const memberSegment of [everyone, emailSegment]) {
        const visibility = { web, email: { memberSegment } };
        const title = memberSegment === everyone ? "Shared crossing" : recipient + " crossing";
        const sent = await send(title, [
          { type: "button", version: 1, buttonText, buttonUrl, visibility },
        ]);
        for (const { paid, article, buttons, plaintext, html, preheader } of sent) {
          const label = title + (paid ? " complimentary" : " free");
          const visible = memberSegment === everyone || recipient === (paid ? "paid" : "free");
          const expected = [opening, note, ...(visible ? [link] : [])].join("\n\n");
          const observed = changed && !visible ? preheader + link : preheader;
          expect.soft(observed, label + " preheader").toBe(expected);
          expect.soft(article, label + " article").toContain(note);
          expect.soft(article.includes(buttonText), label + " label").toBe(visible);
          expect.soft(plaintext, label + " plaintext").toContain(opening + "\n\n" + note);
          expect
            .soft(
              buttons.map((a) => a.text),
              label + " links",
            )
            .toEqual(visible ? [buttonText] : []);
          if (visible) {
            const url = new URL(buttons[0].href);
            assert(
              url.origin === origin && url.pathname.startsWith("/r/"),
              "Expected a local link",
            );
            expect
              .soft(plaintext.includes(buttonText + " [" + url.href + "]"), label + " text link")
              .toBe(true);
            const redirect = await read(url.pathname + url.search);
            expect(redirect.status, label + " redirect").toBe(302);
            const destination = new URL(redirect.headers.get("location")!);
            expect
              .soft(destination.origin + destination.pathname, label + " destination")
              .toBe(buttonUrl);
          } else {
            for (const text of [html, plaintext]) {
              expect
                .soft(text.includes(buttonText) || text.includes(buttonUrl), label + " hidden link")
                .toBe(false);
            }
          }
        }
      }
    });
  },
);

test("Local newsletter delivery after a paid button edit with a missing email object", async () => {
  await withDeliveries(async (send, { origin, read }) => {
    for (const phase of ["control", "edited"] as const) {
      const edit = phase === "edited" ? removeButtonEmail : undefined;
      const restricted = phase === "control" || worker;
      const sent = await send("Evening departure " + phase, [paidButton], "public", edit);
      const { buttonText, buttonUrl } = paidButton;
      for (const { paid, article, html, buttons, plaintext, preheader } of sent) {
        const label = phase + (paid ? " complimentary" : " free");
        const visible = !restricted || paid;
        const text = [opening, note, ...(visible ? [buttonText + " [" + buttonUrl + "]"] : [])];
        const observed = changed && edit && !paid ? preheader + buttonText : preheader;
        expect
          .soft(observed, label + " preheader")
          .toBe(restricted ? text.join("\n\n") : opening + "\n\n" + buttonText);
        expect.soft(article, label + " article").toContain(note);
        expect.soft(article.includes(buttonText), label + " label").toBe(visible);
        expect.soft(plaintext, label + " plaintext").toContain(opening + "\n\n" + note);
        expect(
          buttons.map((a) => a.text),
          label + " buttons",
        ).toEqual(visible ? [buttonText] : []);
        if (visible) {
          const url = new URL(buttons[0].href);
          assert(url.origin === origin && url.pathname.startsWith("/r/"), "Expected a local link");
          expect
            .soft(plaintext, label + " plaintext link")
            .toContain(buttonText + " [" + url.href + "]");
          const redirect = await read(url.pathname + url.search);
          expect(redirect.status, label + " redirect").toBe(302);
          const destination = new URL(redirect.headers.get("location")!);
          expect
            .soft(destination.href, label + " destination")
            .toBe(buttonUrl + "?ref=" + new URL(origin).hostname);
        } else {
          for (const output of [html, plaintext]) {
            expect.soft(output, label + " hidden link").not.toContain(buttonUrl);
            expect.soft(output, label + " hidden label").not.toContain(buttonText);
          }
        }
      }
    }
  });
});

test.each(buttonAudiences)(
  "Delivered newsletters select %s buttons by email segment",
  async (audience) => {
    await withDeliveries(async (send, { origin, read }) => {
      const { forFree, forPaid, webOnly, sharedButtons } = newsletterButtons(audience);
      const sent = await send("Pier access", [...sharedButtons, forFree, forPaid, ...webOnly]);
      for (const { paid, article, html, buttons, plaintext, preheader } of sent) {
        const label = paid ? "complimentary" : "free";
        const visible = [...sharedButtons, paid ? forPaid : forFree];
        const hidden = paid ? forFree : forPaid;
        const links = visible.map((card) => card.buttonText + " [" + card.buttonUrl + "]");
        let observed = preheader;
        if (changed && audience === "no legacy flags") {
          // Drop the paid segment for the free reader and the empty setting for the other reader.
          observed = preheader.replace(links[paid ? 1 : 0], "");
        } else if (changed && paid)
          observed += audience === "legacy omitted web" ? webOnly[1].buttonText : hidden.buttonText;
        else if (changed && !paid && sharedButtons.length)
          observed = preheader.replace(links[0], "");
        expect.soft(observed, label + " preheader").toBe([opening, note, ...links].join("\n\n"));
        expect.soft(article, label + " article").toContain(note);
        expect.soft(plaintext, label + " plaintext").toContain(opening + "\n\n" + note);
        for (const excluded of [hidden, ...webOnly]) {
          for (const output of [html, plaintext]) {
            expect.soft(output, label + " hidden label").not.toContain(excluded.buttonText);
            expect.soft(output, label + " hidden URL").not.toContain(excluded.buttonUrl);
          }
        }
        expect(
          buttons.map((a) => a.text),
          label + " links",
        ).toEqual(visible.map((card) => card.buttonText));
        for (const [index, card] of visible.entries()) {
          expect.soft(article, label + " article").toContain(card.buttonText);
          const url = new URL(buttons[index].href);
          assert(url.origin === origin && url.pathname.startsWith("/r/"), "Expected a local link");
          expect
            .soft(plaintext, label + " text link")
            .toContain(card.buttonText + " [" + url.href + "]");
          const redirect = await read(url.pathname + url.search);
          expect(redirect.status, label + " redirect").toBe(302);
          const destination = new URL(redirect.headers.get("location")!);
          expect
            .soft(destination.href, label + " destination")
            .toBe(card.buttonUrl + "?ref=" + new URL(origin).hostname);
        }
      }
    });
  },
);

test("Delivered newsletters use the first of two repeated dividers for free readers on paid posts", async () => {
  await withDeliveries(async (send) => {
    const paragraph = (text: string) => JSON.parse(content(text).lexical).root.children[0];
    const middle = "The cabin number is seven.";
    const end = "The cabin code is violet.";
    const divider = { type: "paywall", version: 1 };
    const blocks = [divider, paragraph(middle), divider, paragraph(end)];
    for (const visibility of ["public", "paid"] as const) {
      const sent = await send("Pier details " + visibility, blocks, visibility);
      for (const { paid, html, article, plaintext, preheader } of sent) {
        const label = visibility + (paid ? " complimentary" : " free");
        const locked = visibility === "paid" && !paid;
        const lines = locked ? [opening, note] : [opening, note, middle, end];
        // A divider splits even a public send into free and paid renders.
        const header = paid ? [opening, middle, end] : lines;
        const observed = changed && locked ? preheader + end : preheader;
        expect.soft(observed, label + " preheader").toBe(header.join("\n\n"));
        expect.soft(plaintext, label + " plaintext").toContain(lines.join("\n\n"));
        expect
          .soft(html.match(/Become a paid member/g) ?? [], label + " upgrade")
          .toHaveLength(locked ? 1 : 0);
        for (const line of lines) expect.soft(article, label + " article").toContain(line);
        if (locked) {
          for (const marker of [middle, end]) {
            expect.soft(html.includes(marker), label + " raw HTML " + marker).toBe(false);
            expect.soft(article, label + " article").not.toContain(marker);
            expect.soft(plaintext.includes(marker), label + " plaintext " + marker).toBe(false);
          }
        }
      }
    }
  });
});

test("Paragraph greetings use each subscriber's details and respect the post gate", async () => {
  await withDeliveries(async (send) => {
    const paragraph = (text: string) => JSON.parse(content(text).lexical).root.children[0];
    const greeting = 'Hi %%{first_name, "traveler"}%%, welcome %%{name, "aboard"}%%.';
    const details = "For %%{email}%% (%%{status}%%). Keep {name} and %%{unknown}%%.";
    const welcome = "Hello %%{first_name}%% there.";
    const secret = "Cabin key for %%{first_name}%% only.";
    const blocks = [paragraph(greeting), paragraph(details), paragraph(welcome)];
    for (const gated of [false, true]) {
      const sent = gated
        ? await send(
            "Cabins",
            [...blocks, { type: "paywall", version: 1 }, paragraph(secret)],
            "paid",
          )
        : await send("Boarding", blocks);
      for (const { paid, html, article, plaintext, preheader } of sent) {
        const label = (gated ? "gated" : "shared") + (paid ? " complimentary" : " free");
        const hello = paid ? "Hi Leo, welcome Leo Pier & Bay." : "Hi traveler, welcome aboard.";
        const recipient = paid
          ? "For cabin@example.test (complimentary)."
          : "For walkup@example.test (free).";
        const identity = recipient + " Keep {name} and %%{unknown}%%.";
        const noFallback = paid ? "Hello Leo there." : "Hello  there.";
        const header = [opening, ...(gated && !paid ? [note] : []), hello, identity, noFallback];
        if (gated && paid) header.push("Cabin key for Leo only.");
        expect.soft(preheader, label + " preheader").toBe(header.join("\n\n"));
        const body = changed && !gated && !paid ? article.replace(hello, "Hi Leo.") : article;
        for (const [kind, text] of [
          ["article", body],
          ["plaintext", plaintext],
        ]) {
          expect.soft(text, label + " " + kind).toContain(hello);
          expect.soft(text, label + " " + kind).toContain(identity);
          expect.soft(text, label + " " + kind).toContain(noFallback);
          if (gated && paid)
            expect.soft(text, label + " " + kind).toContain("Cabin key for Leo only.");
        }
        for (const text of [html, plaintext]) {
          expect.soft(text, label + " other recipient").not.toContain(paid ? free : comped);
          if (!paid) expect.soft(text, label + " free reader").not.toMatch(/Cabin key|Leo Pier/);
        }
        if (paid) expect.soft(html, label + " escaped name").toContain("Leo Pier &amp; Bay");
      }
    }
  }, "Leo Pier & Bay");
});

test("Newsletter delivery selects the preheader for the rendered audience", async () => {
  await withDeliveries(async (send) => {
    // A shared send uses web text for both recipients. A paid CTA or a
    // paywall splits the send, so the free variant uses filtered email text.
    const cta = {
      type: "email-cta",
      version: 1,
      segment: "status:-free",
      html: `<p>${offer}</p>`,
      showButton: false,
      showDividers: false,
    };
    const gated = [
      { type: "paywall", version: 1 },
      ...JSON.parse(content(offer).lexical).root.children,
    ];
    const editions = [
      { title: "Pier news", kind: "shared", blocks: [] },
      { title: "Cabin news", kind: "cta", blocks: [cta] },
      { title: "Boarding details", kind: "paywall", blocks: gated },
    ];
    for (const { title, kind, blocks } of editions) {
      const sent = await send(title, blocks, kind === "paywall" ? "paid" : "public");
      for (const { paid, article, plaintext, html, preheader } of sent) {
        for (const text of [article, plaintext]) {
          expect(text.includes(opening)).toBe(true);
          expect(text.includes(note)).toBe(true);
          expect(text.includes(offer)).toBe(kind !== "shared" && paid);
        }
        if (!paid) expect(html).not.toContain(offer);
        const actual = changed && kind === "paywall" && !paid ? preheader + offer : preheader;
        const web = kind === "paywall" ? opening + "\n\n" + offer : opening;
        const expected = kind !== "shared" && !paid ? opening + "\n\n" + note : web;
        expect.soft(actual, title + (paid ? " paid preheader" : " free preheader")).toBe(expected);
      }
    }
  });
});

test("Button audiences in delivered mail follow the saved visibility fields", async () => {
  await withDeliveries(async (send) => {
    const all = "status:free,status:-free";
    const web = { nonMember: true, memberSegment: all };
    const buttonText = "Reserve a cabin";
    const buttonUrl = "https://ferry.example.test/reserve/";
    const filtered = opening + "\n\n" + note;
    const included = filtered + "\n\n" + buttonText + " [" + buttonUrl + "]";
    const shared = opening + "\n\n" + buttonText;
    // One button per edition. Even an omitted restricted card changes
    // the source of the preheader for the whole message.
    const editions = [
      ["Combined", { showOnEmail: true, segment: all }, filtered, filtered],
      ["No flag", { segment: "status:free" }, shared, shared],
      ["Walkups", { showOnEmail: true, segment: "status:free" }, included, filtered],
      ["Disabled", { showOnEmail: false, segment: "status:free" }, filtered, filtered],
      ["Unknown", { showOnEmail: true, segment: "unknown" }, filtered, filtered],
      ["Implicit unknown", { segment: "unknown" }, shared, shared],
      ["Implicit paid", { segment: "status:-free" }, shared, shared],
      ["Members", { emailOnly: false, segment: "status:paid" }, filtered, included],
      ["Current", { showOnEmail: false, email: { memberSegment: all } }, shared, shared],
      ["Paid divider", { segment: "status:free" }, filtered, shared, true],
    ] as const;
    for (const [title, fields, freeHeader, paidHeader, gated = false] of editions) {
      const button = {
        type: "button",
        version: 1,
        buttonText,
        buttonUrl,
        visibility: { web, ...fields },
      };
      const sent = gated
        ? await send(title, [{ type: "paywall", version: 1 }, button], "paid")
        : await send(title, [button]);
      for (const { paid, article, buttons, plaintext, html, preheader } of sent) {
        const label = title + (paid ? " paid" : " free");
        const expected = paid ? paidHeader : freeHeader;
        const visible = expected !== filtered;
        const body = changed && title === "Combined" && !paid ? article + buttonText : article;
        expect.soft(preheader, label + " preheader").toBe(expected);
        expect
          .soft(
            buttons.map((a) => a.text),
            label + " links",
          )
          .toEqual(visible ? [buttonText] : []);
        expect.soft(body.includes(buttonText), label + " article").toBe(visible);
        expect.soft(plaintext.includes(buttonText), label + " plaintext").toBe(visible);
        for (const text of [html, plaintext]) {
          expect(text.includes(opening) && text.includes(note), label).toBe(true);
          if (!visible)
            expect
              .soft(text.includes(buttonUrl) || text.includes(buttonText), label + " hidden button")
              .toBe(false);
        }
      }
    }

    // The same metadata hides the button, but does not give code or
    // horizontal rules their own audience. The post gate still applies.
    const visibility = { web, showOnEmail: true, segment: all };
    const code = "print(42)";
    const blocks = [
      { type: "codeblock", version: 1, code, visibility },
      { type: "horizontalrule", version: 1, visibility },
      { type: "button", version: 1, buttonText, buttonUrl, visibility },
    ];
    for (const gated of [false, true]) {
      const sent = gated
        ? await send("Paid sample", [{ type: "paywall", version: 1 }, ...blocks], "paid")
        : await send("Public sample", blocks);
      for (const { paid, article, html, plaintext, preheader } of sent) {
        const access = !gated || paid;
        expect.soft(html.includes("kg-hr-card")).toBe(access);
        for (const text of [article, plaintext, preheader]) {
          expect.soft(text.includes(code)).toBe(access);
          expect.soft(text.includes(buttonText)).toBe(false);
        }
      }
    }
  });
});
