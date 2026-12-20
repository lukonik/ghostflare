import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { fixture } from "../fixture";
import { admin, withMemberPublication, worker } from "../member-helpers";

test("Edit a public staff profile and reopen it at the saved slug", async () => {
  await withMemberPublication(
    async ({ page, owner, password }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.route("https://fonts.bunny.net/css?**", (route) =>
        route.fulfill({ contentType: "text/css", body: "" }),
      );
      expect(
        (
          await page.request.post(admin + "session/", {
            data: { username: fixture.email, password },
          })
        ).status(),
      ).toBe(201);

      await page.goto("/ghost/#/my-profile");
      const saved = {
        name: "Avery Park",
        slug: "avery-at-the-harbor",
        location: "South Harbor",
        bio: "Reporting from the evening ferry.",
        website: "https://avery.example.test/",
        twitter: "@averyferries",
        linkedin: "company/harbor_ferries",
        mastodon: "mastodon.social/@avery",
      };
      const profile = page.getByTestId("user-detail-modal");
      await profile.getByLabel("Full name").fill(saved.name);
      await profile.getByLabel("Slug").fill(saved.slug);
      await profile.getByLabel("Location").fill(saved.location);
      await profile.getByLabel("Bio").fill(saved.bio);
      if (worker) {
        await page.getByTestId("owner-user").waitFor();
        const directory = (url: URL) => url.pathname === admin + "users/";
        const message = "Staff directory temporarily unavailable.";
        await page.route(directory, (route) =>
          route.fulfill({ status: 503, json: { errors: [{ message }] } }),
        );
        const [failed] = await Promise.all([
          page.waitForResponse((response) => directory(new URL(response.url()))),
          page.evaluate(() => window.dispatchEvent(new Event("visibilitychange"))),
        ]);
        expect(failed.status()).toBe(503);
        await page.getByText(message, { exact: false }).waitFor();
        expect(await profile.getByLabel("Full name").inputValue()).toBe(saved.name);
        expect(await profile.getByLabel("Bio").inputValue()).toBe(saved.bio);
        await page.unroute(directory);

        const path = new URL(page.url()).hash;
        const confirmation = page.waitForEvent("dialog").then((dialog) => dialog.dismiss());
        await Promise.all([
          confirmation,
          profile.getByRole("button", { name: "Close", exact: true }).click(),
        ]);
        await expect.poll(() => new URL(page.url()).hash).toBe(path);
        expect(await profile.getByLabel("Full name").inputValue()).toBe(saved.name);
      }
      await profile
        .getByTestId("profile-image-upload")
        .setInputFiles(fileURLToPath(new URL("../ferry.png", import.meta.url)));
      const portrait = profile.getByTestId("profile-image-preview");
      await portrait.waitFor();
      const profileImage = await portrait.getAttribute("src");
      expect(profileImage).toBeTruthy();

      const socialLinks = profile.getByRole("tab", { name: "Social Links" });
      await socialLinks.click();
      await profile.getByTestId("website-input").fill(saved.website);
      await profile.getByTestId("x-input").fill(saved.twitter);
      await profile
        .getByTestId("linkedin-input")
        .fill("https://uk.linkedin.com/company/harbor_ferries");
      await profile.getByTestId("mastodon-input").fill("@avery@mastodon.social");
      const [response] = await Promise.all([
        page.waitForResponse(
          (result) =>
            new URL(result.url()).pathname === admin + "users/" + owner.id + "/" &&
            result.request().method() === "PUT",
        ),
        profile.getByRole("button", { name: "Save", exact: true }).click(),
      ]);
      expect(response.status()).toBe(200);
      expect((await response.json()).users[0]).toMatchObject({
        ...saved,
        profile_image: profileImage,
      });
      const profilePath = "/settings/staff/" + saved.slug;
      await expect.poll(() => new URL(page.url()).hash).toBe("#" + profilePath + "/social-links");

      await page.reload();
      await expect
        .poll(() => profile.getByTestId("website-input").inputValue())
        .toBe(saved.website);
      await expect
        .poll(() => profile.getByTestId("x-input").inputValue())
        .toBe("https://x.com/averyferries");
      expect(await profile.getByTestId("linkedin-input").inputValue()).toBe(
        "https://www.linkedin.com/company/harbor_ferries",
      );
      expect(await profile.getByTestId("mastodon-input").inputValue()).toBe(
        "https://mastodon.social/@avery",
      );
      await expect
        .poll(() =>
          portrait.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0),
        )
        .toBe(true);
      const evidence = "test-results/authors/" + (worker ? "worker" : "ghost");
      const mask = [profile.getByTestId("staff-access-token")];
      await page.evaluate(() => document.fonts.ready.then(() => true));
      await page.screenshot({
        path: evidence + "-profile-social-1280.png",
        animations: "disabled",
        mask,
        maskColor: "#f4f4f5",
      });
      await profile.getByRole("tab", { name: "Profile", exact: true }).click();
      await expect.poll(() => profile.getByLabel("Full name").inputValue()).toBe(saved.name);
      expect(await profile.getByLabel("Slug").inputValue()).toBe(saved.slug);
      expect(await profile.getByLabel("Location").inputValue()).toBe(saved.location);
      expect(await profile.getByLabel("Bio").inputValue()).toBe(saved.bio);
      expect(await portrait.getAttribute("src")).toBe(profileImage);
      await profile.getByLabel("Bio").scrollIntoViewIfNeeded();
      await page.screenshot({
        path: evidence + "-profile-fields-1280.png",
        animations: "disabled",
        mask,
        maskColor: "#f4f4f5",
      });
    },
    { port: 2394 },
  );
});
