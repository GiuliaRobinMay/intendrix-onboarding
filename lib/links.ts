// What a community link has to look like, and what is wrong when it
// does not.
//
// Three links belong to a client, and they look alike enough to be
// mixed up: the space (where the team meets), the plan (the access rule,
// an admin page) and the invitation (the plan's landing page link, with
// a token, the only one a member is ever sent). A space link pasted into
// the invitation field sends a whole team to the community's front door,
// which is exactly what happened once. So every field reads the shape of
// what it is given and says, in words, what it is instead.

const COMMUNITY_HOSTS = ["intendrix.ai", "www.intendrix.ai", "transformational-leaders.mn.co"];

function parse(url: string): URL | null {
  try {
    const u = new URL(url.trim());
    return u.protocol === "https:" ? u : null;
  } catch {
    return null;
  }
}

const wrongPlace = (u: URL): string | null =>
  COMMUNITY_HOSTS.includes(u.hostname.toLowerCase())
    ? null
    : "This is not a link into the community (intendrix.ai).";

/** The invitation link: the plan's landing page link, with its token.
 *  Null when it is one; otherwise what it is instead. Empty is "not
 *  yet", which the pages say on their own. */
export function invitationLinkProblem(url: string | null | undefined): string | null {
  const raw = (url ?? "").trim();
  if (!raw) return null;
  const u = parse(raw);
  if (!u) return "This is not a complete web address. It has to start with https://";
  const place = wrongPlace(u);
  if (place) return place;
  const path = u.pathname.replace(/\/+$/, "");
  if (path.startsWith("/spaces/"))
    return "This is a space link. A member needs the plan's Plan Landing Page link, which carries a token.";
  if (path.startsWith("/settings/payments/plans/"))
    return "This is the plan's admin page. Open the plan and copy its Plan Landing Page link, the first link, not the ones under Advanced Options.";
  if (!/^\/plans\/\d+$/.test(path))
    return path === "" || path === "/"
      ? "This is the community's front door. A member needs the plan's Plan Landing Page link."
      : "This is not a plan link. A member needs the plan's Plan Landing Page link.";
  const token = u.searchParams.get("bundle_token") ?? "";
  if (!/^[a-f0-9]{16,}$/i.test(token))
    return "The token is missing: a complete invitation link contains ?bundle_token=… Copy the whole Plan Landing Page link, from the formula bar if it comes from Sheets.";
  return null;
}

/** The space link: a space in the community. */
export function spaceLinkProblem(url: string | null | undefined): string | null {
  const raw = (url ?? "").trim();
  if (!raw) return null;
  const u = parse(raw);
  if (!u) return "This is not a complete web address. It has to start with https://";
  const place = wrongPlace(u);
  if (place) return place;
  if (/^\/plans\/\d+/.test(u.pathname)) return "This is a plan link, not the space.";
  if (!/^\/spaces\/\d+/.test(u.pathname))
    return "This is not a space link. Open the team's space and copy its address: it contains /spaces/.";
  return null;
}

/** The plan link: the plan's page in the community, admin or public. */
export function planLinkProblem(url: string | null | undefined): string | null {
  const raw = (url ?? "").trim();
  if (!raw) return null;
  const u = parse(raw);
  if (!u) return "This is not a complete web address. It has to start with https://";
  const place = wrongPlace(u);
  if (place) return place;
  if (/^\/spaces\/\d+/.test(u.pathname)) return "This is a space link, not the plan.";
  if (!/\/plans\/\d+/.test(u.pathname))
    return "This is not a plan link. Open the plan under Settings, Plans and copy its address.";
  return null;
}

export const LINK_PROBLEM = {
  spaceUrl: spaceLinkProblem,
  planUrl: planLinkProblem,
  inviteUrl: invitationLinkProblem,
} as const;
