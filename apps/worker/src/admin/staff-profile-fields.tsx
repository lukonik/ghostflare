import { Button } from "@ui-sdk/react/button";
import { Input } from "@ui-sdk/react/input";
import { Camera, X } from "lucide-react";
import { staffSocialFields, type StaffSocialField, type StaffUser } from "./staff-access";

export const profileFields = [
  "name",
  "slug",
  "location",
  "bio",
  "website",
  ...staffSocialFields,
  "profile_image",
  "cover_image",
] as const;
export type ProfileField = (typeof profileFields)[number];
export type ProfileDetails = Record<ProfileField, string>;
export type ProfileErrors = Partial<Record<ProfileField, string>>;
export type ProfileImageField = "profile_image" | "cover_image";

export function profileSection(field: ProfileField) {
  if (field === "website" || staffSocialFields.some((social) => field === social))
    return "social-links";
  return "profile";
}

interface SocialPath {
  url: string;
  handle: string;
  username: RegExp;
  nested?: boolean;
  allowDecorativeAt?: boolean;
}

interface Platform {
  label: string;
  domain: string;
  aliases?: string[];
  placeholder: string;
  paths: SocialPath[];
  invalidUsername: string;
  fullPath?: boolean;
  lowercaseDid?: boolean;
}

const instagramUsername = /^(?!\.)(?!.*\.\.)(?!.*\.$)[\w.]{1,30}$/;
const linkedinUsername = /^[\p{L}\p{M}\p{N}-]{3,100}$/u;
const linkedinOrganization = /^[\p{L}\p{M}\p{N}_-]{3,100}$/u;

// The stored handle and canonical URL prefixes follow Ghost's platform definitions.
const socialPlatforms: Record<Exclude<StaffSocialField, "mastodon">, Platform> = {
  twitter: {
    label: "X",
    domain: "x.com",
    aliases: ["twitter.com"],
    placeholder: "https://x.com/username",
    paths: [{ url: "", handle: "@", username: /^\w{1,15}$/ }],
    invalidUsername: "Your Username is not a valid Twitter Username",
  },
  facebook: {
    label: "Facebook",
    domain: "www.facebook.com",
    placeholder: "https://www.facebook.com/username",
    paths: [{ url: "", handle: "", username: /^\S+$/ }],
    invalidUsername: "The URL must be in a format like https://www.facebook.com/yourPage",
    fullPath: true,
  },
  linkedin: {
    label: "LinkedIn",
    domain: "www.linkedin.com",
    placeholder: "https://www.linkedin.com/in/username",
    paths: [
      { url: "in/", handle: "", username: linkedinUsername },
      { url: "pub/", handle: "pub/", username: linkedinUsername, nested: true },
      { url: "company/", handle: "company/", username: linkedinOrganization },
      { url: "school/", handle: "school/", username: linkedinOrganization },
    ],
    invalidUsername: "Your Username is not a valid LinkedIn Username",
  },
  bluesky: {
    label: "Bluesky",
    domain: "bsky.app",
    placeholder: "https://bsky.app/profile/username",
    paths: [
      {
        url: "profile/",
        handle: "",
        allowDecorativeAt: true,
        username:
          /^(?:did:plc:[a-z2-7]{24}|[a-zA-Z0-9._]{1,15}|(?=.{1,191}$)[a-zA-Z0-9._-]+\.[a-zA-Z0-9._-]+)$/,
      },
    ],
    invalidUsername: "Your Username is not a valid Bluesky Username",
    lowercaseDid: true,
  },
  threads: {
    label: "Threads",
    domain: "www.threads.net",
    aliases: ["threads.com"],
    placeholder: "https://threads.net/@username",
    paths: [
      { url: "@", handle: "@", username: instagramUsername },
      { url: "", handle: "@", username: instagramUsername },
    ],
    invalidUsername: "The URL must be in a format like https://www.threads.net/@yourUsername",
  },
  tiktok: {
    label: "TikTok",
    domain: "www.tiktok.com",
    placeholder: "https://www.tiktok.com/@username",
    paths: [{ url: "@", handle: "@", username: /^(?!\.)(?!.*\.\.)(?!.*\.$)[\w.]{2,24}$/ }],
    invalidUsername: "Your Username is not a valid TikTok Username",
  },
  youtube: {
    label: "YouTube",
    domain: "www.youtube.com",
    placeholder: "https://www.youtube.com/@channel",
    paths: [
      {
        url: "@",
        handle: "@",
        username: /^(?![._-])(?!.*\.\.)(?!.*[._-]$)[\p{L}\p{M}\p{N}._-]{3,30}$/u,
      },
      { url: "user/", handle: "user/", username: /^[\w.-]{1,50}$/ },
      { url: "channel/", handle: "channel/", username: /^UC[a-zA-Z0-9_-]{22}$/ },
    ],
    invalidUsername: "Your Username is not a valid YouTube Username",
  },
  instagram: {
    label: "Instagram",
    domain: "www.instagram.com",
    placeholder: "https://www.instagram.com/username",
    paths: [{ url: "", handle: "", username: instagramUsername }],
    invalidUsername: "Your Username is not a valid Instagram Username",
  },
};

const mastodonError =
  "The URL must be in a format like @username@instance.tld or https://instance.tld/@username or https://website.com/@username@instance.tld";
const mastodon = { label: "Mastodon", placeholder: "https://mastodon.social/@username" };

function mastodonProfile(input: string) {
  const handle = input.match(/^@([^@/]+)@([^/]+)$/);
  const value = handle ? handle[2] + "/@" + handle[1] : input.replace(/^https?:\/\//, "");
  const route = value.match(/^([^/]+)\/@([^@/]+)(?:@([^/]+))?$/);
  const hostPattern = /^(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?\.)+[\p{L}]{2,}$/u;
  if (!route || !hostPattern.test(route[1]) || (route[3] && !hostPattern.test(route[3]))) {
    throw new Error(mastodonError);
  }
  return { stored: value, display: "https://" + value };
}

function decodeUsername(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function profileLink(field: StaffSocialField, raw: string, stored = false) {
  const input = raw.trim();
  if (!input) return { stored: "", display: "" };
  if (field === "mastodon") return mastodonProfile(input);

  const platform = socialPlatforms[field];
  const domains = [platform.domain.replace(/^www\./, ""), ...(platform.aliases ?? [])];
  const knownDomain = (host: string) =>
    domains.some((domain) => host === domain || host.endsWith("." + domain));
  const candidate = URL.parse(
    input.startsWith("//")
      ? "https:" + input
      : /^[a-z][\w+.-]*:\/\//i.test(input)
        ? input
        : "https://" + input,
  );
  const asUrl =
    !stored &&
    (/^(?:[a-z][\w+.-]*:\/\/|\/\/|www\.)/i.test(input) ||
      Boolean(candidate && knownDomain(candidate.hostname)));
  const invalidUrl =
    field === "facebook" || field === "threads"
      ? platform.invalidUsername
      : "The URL must be in a format like " + platform.placeholder;
  let name = input.replace(/^\//, "");
  let route: SocialPath | undefined;
  let prefix = "";
  if (asUrl) {
    if (
      !candidate ||
      !["http:", "https:"].includes(candidate.protocol) ||
      !knownDomain(candidate.hostname) ||
      candidate.username ||
      candidate.password ||
      candidate.port
    ) {
      throw new Error(invalidUrl);
    }
    name = candidate.pathname.slice(1) + candidate.search + candidate.hash;
    route = platform.paths.find(({ url }) => name.startsWith(url));
    if (!route || name.length <= route.url.length) throw new Error(invalidUrl);
    prefix = route.url;
  } else {
    route = platform.paths.find((option) => option.handle && name.startsWith(option.handle));
    if (route) prefix = route.handle;
    else {
      route = platform.paths[0];
      if (field === "linkedin" && name.startsWith("in/")) prefix = "in/";
    }
  }

  name = name.slice(prefix.length);
  if (!prefix || route.allowDecorativeAt) name = name.replace(/^@/, "");
  if (asUrl && !platform.fullPath && !route.nested) name = name.split("/")[0];
  name = name.replace(/\/$/, "");
  if (!platform.fullPath) name = decodeUsername(name);
  name = name.normalize("NFC");
  if (platform.lowercaseDid && /^did:plc:/i.test(name)) name = name.toLowerCase();

  const [username, ...segments] = route.nested ? name.split("/") : [name];
  if (
    !route.username.test(username) ||
    segments.some((segment) => segment && !/^[\p{L}\p{M}\p{N}-]+$/u.test(segment))
  ) {
    throw new Error(platform.invalidUsername);
  }

  const urlPrefix = field === "threads" ? "@" : route.url;
  return {
    stored: route.handle + name,
    display: "https://" + platform.domain + "/" + urlPrefix + name,
  };
}

function displaySocialValue(field: StaffSocialField, value: string) {
  try {
    return profileLink(field, value, true).display;
  } catch {
    // A legacy handle remains editable even if it predates the platform's rules.
    return value;
  }
}

export function readProfile(user: StaffUser): ProfileDetails {
  const profile = Object.fromEntries(
    profileFields.map((field) => [field, user[field] ?? ""]),
  ) as ProfileDetails;
  for (const field of staffSocialFields) profile[field] = displaySocialValue(field, profile[field]);
  return profile;
}
export function profileChanges(details: ProfileDetails, original: ProfileDetails) {
  const changes: Partial<ProfileDetails> = {};
  const errors: ProfileErrors = {};
  if (!details.name.trim()) errors.name = "Name is required";
  if (details.location.length > 150) errors.location = "Location is too long";
  if (details.bio.length > 250) errors.bio = "Bio is too long";
  if (details.website) {
    const value = details.website.trim();
    const link = URL.parse(/^[a-z][\w+.-]*:\/\//i.test(value) ? value : "http://" + value);
    if (
      !link ||
      !["http:", "https:", "ftp:"].includes(link.protocol) ||
      !link.hostname.includes(".") ||
      /\s/.test(value) ||
      value.length > 2000
    ) {
      errors.website = "Enter a valid URL";
    }
  }

  for (const field of profileFields) {
    if (details[field] !== original[field]) changes[field] = details[field].trim();
  }
  for (const field of staffSocialFields) {
    const value = changes[field];
    if (value === undefined) continue;
    try {
      changes[field] = profileLink(field, value).stored;
    } catch (error) {
      errors[field] = error instanceof Error ? error.message : "Enter a valid profile URL.";
    }
  }
  return { changes, errors };
}

export function PublicProfileFields({
  section,
  profile,
  baseUrl,
  disabled,
  errors,
  onChange,
  onSocialBlur,
}: {
  section: "profile" | "social-links";
  profile: ProfileDetails;
  baseUrl: string;
  disabled: boolean;
  errors: ProfileErrors;
  onChange: (field: ProfileField, value: string) => void;
  onSocialBlur: (field: ProfileField, value: string, error?: string) => void;
}) {
  function input(
    field: ProfileField,
    label: string,
    {
      maxLength,
      help,
      placeholder,
      testId,
    }: {
      maxLength?: number;
      help?: string;
      placeholder?: string;
      testId?: string;
    } = {},
  ) {
    const error = errors[field];
    const social = staffSocialFields.find((key) => key === field);
    return (
      <div key={field} className="grid gap-2 text-sm">
        <label htmlFor={"staff-" + field} className="font-semibold">
          {label}
        </label>
        <Input
          id={"staff-" + field}
          className="staff-input"
          data-testid={testId}
          placeholder={placeholder}
          maxLength={maxLength}
          value={profile[field]}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={error || help ? "staff-" + field + "-help" : undefined}
          readOnly={disabled}
          onValueChange={(value) => onChange(field, value)}
          onBlur={() => {
            if (!social || disabled || !profile[field]) return;
            const value = profile[field];
            try {
              const { display } = profileLink(social, value);
              onSocialBlur(field, display);
            } catch (failure) {
              onSocialBlur(
                field,
                value,
                failure instanceof Error ? failure.message : "Enter a valid profile URL.",
              );
            }
          }}
        />
        {(error || help) && (
          <p id={"staff-" + field + "-help"} className={error ? "text-red-700" : "text-gray-500"}>
            {error || help}
          </p>
        )}
      </div>
    );
  }

  if (section === "social-links") {
    return (
      <>
        {input("website", "Website", {
          maxLength: 2000,
          placeholder: "https://example.com",
          testId: "website-input",
        })}
        {staffSocialFields.map((field) => {
          const { label, placeholder } = field === "mastodon" ? mastodon : socialPlatforms[field];
          return input(field, label, {
            maxLength: 2000,
            placeholder,
            testId: (field === "twitter" ? "x" : field) + "-input",
          });
        })}
      </>
    );
  }

  return (
    <>
      {input("name", "Full name", {
        maxLength: 191,
        help: "Use your real name so people can recognize you",
      })}
      {input("slug", "Slug", {
        maxLength: 191,
        help: baseUrl.replace(/\/$/, "") + "/author/" + profile.slug,
      })}
      {input("location", "Location", { maxLength: 65535, help: "Where in the world do you live?" })}
      <div className="grid gap-2 text-sm">
        <label htmlFor="staff-bio" className="font-semibold">
          Bio
        </label>
        <textarea
          id="staff-bio"
          className="staff-input min-h-24 resize-y"
          maxLength={65535}
          value={profile.bio}
          aria-invalid={Boolean(errors.bio) || undefined}
          aria-describedby="staff-bio-help"
          readOnly={disabled}
          onChange={(event) => onChange("bio", event.target.value)}
        />
        <p id="staff-bio-help" className={errors.bio ? "text-red-700" : "text-gray-500"}>
          {errors.bio ||
            "Recommended: 250 characters. You‘ve used " + profile.bio.length.toLocaleString()}
        </p>
      </div>
    </>
  );
}

export function ProfileImage({
  kind,
  value,
  disabled,
  editable,
  onUpload,
  onRemove,
}: {
  kind: ProfileImageField;
  value: string;
  disabled: boolean;
  editable: boolean;
  onUpload: (file: File) => void;
  onRemove: () => void;
}) {
  const portrait = kind === "profile_image";
  const id = portrait ? "profile-image" : "cover-image";
  const label = portrait ? "profile image" : "cover image";
  return (
    <div className="relative flex items-center gap-3">
      {value && (
        <img
          data-testid={id + "-preview"}
          src={value}
          alt=""
          className={
            portrait ? "size-14 rounded-full object-cover" : "h-14 w-28 rounded-md object-cover"
          }
        />
      )}
      {editable && (
        <>
          <label
            className="staff-button-outline relative focus-within:ring-2 focus-within:ring-gray-500"
            title={(value ? "Change " : "Upload ") + label}
          >
            {portrait && <Camera size={17} aria-hidden />}
            <span className={portrait ? "sr-only" : undefined}>
              {(value ? "Change " : "Upload ") + label}
            </span>
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              data-testid={id + "-upload"}
              disabled={disabled}
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                if (file) onUpload(file);
                event.currentTarget.value = "";
              }}
            />
          </label>
          {value && (
            <Button
              type="button"
              aria-label={"Remove " + label}
              disabled={disabled}
              className="rounded p-1 hover:bg-gray-100"
              onClick={onRemove}
            >
              <X size={16} aria-hidden />
            </Button>
          )}
        </>
      )}
    </div>
  );
}
