// Who is inside, client by client — the one reading both the Community
// tab and the "Check who joined" pass are built on.
//
// Every client has one plan in Mighty Networks, and that plan is what
// their people come in through — so the plan's member list IS the
// client's people inside, exactly, with no guessing from addresses.
// The hosts (the Phoenix team) sit on every plan and on nobody's list;
// they are left out.
//
// Which plan is the client's: the one in their plan link when it is
// filled in, otherwise the plan whose name carries the client's name —
// returned as a guess the page can offer to save, so the link gets
// filled in from the community rather than typed.
//
// Each person inside is matched to the client's list by address, then
// by name — somebody who joined with another address than the one on
// the list still has the same name. Whoever matches nothing is shown
// as inside but not on the list.

import type { Pool } from "pg";
import {
  fetchPlanMembers,
  fetchPlans,
  fetchSpaces,
  mightyConfigured,
  type CommunityMember,
  type CommunityPlan,
  type CommunitySpace,
} from "@/lib/server/mighty";

/* eslint-disable @typescript-eslint/no-explicit-any */

export interface ClientCommunity {
  plan: { id: string; name: string; url: string; guessed: boolean } | null;
  reason?: string;
  /** the invitation link names a plan, and it is not this client's */
  inviteProblem?: string;
  /** memberId → what the plan said */
  inside: Record<string, { joinedAt: string | null; email: string }>;
  /** inside on the plan, matched to nobody on the list */
  extra: Array<{ name: string | null; email: string; joinedAt: string | null }>;
}

/** A client space in the community that no client here points at yet. */
export interface NewSpace {
  id: string;
  name: string;
  url: string;
  plan: { id: string; name: string; url: string } | null;
}

export type CommunityByClient =
  | {
      ok: true;
      at: string;
      clients: Record<string, ClientCommunity>;
      spaces: NewSpace[];
      /** why the spaces could not be told apart, when they could not */
      spacesReason?: string;
    }
  | { ok: false; reason: string };

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");

/** The invitation link names a plan by id. When the community knows
 *  that plan under another client's name, say so: a whole team sent to
 *  the wrong door is the one mistake a link check must catch. Null when
 *  the link is empty, names this client's plan, or names nothing. */
export function invitationMismatch(
  client: { name: string; short_name: string | null; plan_url: string | null },
  inviteUrl: string | null | undefined,
  plans: CommunityPlan[]
): string | null {
  const id = (inviteUrl ?? "").match(/\/plans\/(\d+)/)?.[1];
  if (!id) return null;
  const named = plans.find((p) => p.id === id);
  if (!named) return `This invitation link names a plan the community does not have (id ${id}).`;
  const own = planFor(client, plans);
  if (own && own.plan.id === id) return null;
  // no plan of their own found: judge the named plan by its name
  const stem = squash(named.name.replace(/\s*\|\s*[^|]*$/, ""));
  const mine = squash(client.name);
  const short = squash(client.short_name ?? "");
  const looksMine =
    (stem.length >= 5 && (mine.startsWith(stem) || stem.startsWith(mine))) ||
    (short.length > 3 && stem.startsWith(short));
  if (!own && looksMine) return null;
  return `This invitation link belongs to the plan “${named.name}”${
    own ? `, not to this client's plan “${own.plan.name}”` : ", which does not carry this client's name"
  }.`;
}

/** The client's plan: named in their plan link, or guessed from its name. */
function planFor(
  client: { name: string; short_name: string | null; plan_url: string | null },
  plans: CommunityPlan[]
): { plan: CommunityPlan; guessed: boolean } | null {
  const fromLink = client.plan_url?.match(/\/plans\/(\d+)/)?.[1];
  if (fromLink) {
    const plan = plans.find((p) => p.id === fromLink) ?? {
      id: fromLink,
      name: "the plan in the link",
      url: client.plan_url!,
    };
    return { plan, guessed: false };
  }
  const name = squash(client.name);
  const short = squash(client.short_name ?? "");
  const firstWord = squash(client.name.split(/\s+/)[0] ?? "");
  // "2|42 Community Church | Intendrix Access" is the client's name and a
  // tail; the tail goes, the bar inside the name stays
  const stem = (p: CommunityPlan) => squash(p.name.replace(/\s*\|\s*[^|]*$/, ""));
  const either = (a: string, b: string) =>
    a.length >= 5 && b.length >= 5 && (a.startsWith(b) || b.startsWith(a));
  const candidates = plans.filter((p) => !/phoenix|template|tester/i.test(p.name));
  const hit =
    candidates.find((p) => either(stem(p), name)) ??
    candidates.find((p) => either(squash(p.name), name)) ??
    candidates.find((p) => short.length > 3 && stem(p).startsWith(short)) ??
    candidates.find((p) => firstWord.length > 4 && stem(p).startsWith(firstWord));
  return hit ? { plan: hit, guessed: true } : null;
}

export async function communityByClient(pool: Pool): Promise<CommunityByClient> {
  if (!mightyConfigured)
    return { ok: false, reason: "the community is not connected — MIGHTY_API_TOKEN is not set" };

  const plansOut = await fetchPlans();
  if (!plansOut.ok) return { ok: false, reason: plansOut.reason };
  const plans = plansOut.plans;

  const [{ rows: clients }, { rows: members }, spacesOut] = await Promise.all([
    pool
      .query(`select id, name, short_name, plan_url, space_url, invite_url from clients`)
      .catch(() =>
        pool.query(
          `select id, name, short_name, null as plan_url, space_url, invite_url from clients`
        )
      ),
    pool.query(`select id, client_id, name, email from members`),
    fetchSpaces(),
  ]);

  // the Phoenix team comes in through its own plan; whoever is on it is
  // a host wherever else they appear
  const phoenixPlan = plans.find((p) => /phoenix/i.test(p.name) && /team/i.test(p.name));
  const hosts = new Set<string>();
  if (phoenixPlan) {
    const out = await fetchPlanMembers(phoenixPlan.id);
    if (out.ok) for (const m of out.members) if (m.email) hosts.add(m.email);
  }

  // one read per plan, however many clients share the view
  const resolved = (clients as any[]).map((c) => ({ client: c, found: planFor(c, plans) }));
  const planIds = [...new Set(resolved.map((r) => r.found?.plan.id).filter(Boolean))] as string[];
  const membersByPlan = new Map<string, Awaited<ReturnType<typeof fetchPlanMembers>>>();
  await Promise.all(
    planIds.map(async (id) => membersByPlan.set(id, await fetchPlanMembers(id)))
  );

  const out: Record<string, ClientCommunity> = {};

  for (const { client, found } of resolved) {
    const entry: ClientCommunity = {
      plan: found ? { ...found.plan, guessed: found.guessed } : null,
      inside: {},
      extra: [],
    };
    const mismatch = invitationMismatch(client, client.invite_url, plans);
    if (mismatch) entry.inviteProblem = mismatch;
    out[client.id] = entry;
    if (!found) {
      entry.reason = "no plan in the community carries this client's name — paste the plan link";
      continue;
    }
    const read = membersByPlan.get(found.plan.id);
    if (!read || !read.ok) {
      entry.reason = read ? read.reason : "the plan's members could not be read";
      continue;
    }

    const people: CommunityMember[] = read.members.filter(
      (m) => !m.host && !(m.email && hosts.has(m.email))
    );
    const mine = (members as any[]).filter((m) => m.client_id === client.id);
    const byEmail = new Map(
      mine.filter((m) => m.email).map((m) => [String(m.email).trim().toLowerCase(), m])
    );
    const byName = new Map(mine.map((m) => [squash(String(m.name)), m]));
    const taken = new Set<string>();

    for (const p of people) {
      const hit =
        (p.email && byEmail.get(p.email)) ||
        (p.name && byName.get(squash(p.name))) ||
        null;
      if (hit && !taken.has(hit.id)) {
        taken.add(hit.id);
        entry.inside[hit.id] = { joinedAt: p.joinedAt, email: p.email };
      } else entry.extra.push({ name: p.name, email: p.email, joinedAt: p.joinedAt });
    }
  }

  // ——— client spaces in the community that are not here yet ————————
  // The client spaces live together under TEAM CONNECT. When the API
  // names the group, that is the test; when it only numbers it, the
  // group that holds the spaces of the clients already here is the one.
  const spaceIdOf = (url: string | null) => url?.match(/\/spaces\/(\d+)/)?.[1] ?? null;
  const knownIds = new Set(
    (clients as any[]).map((c) => spaceIdOf(c.space_url)).filter(Boolean) as string[]
  );
  const claimed = (sp: CommunitySpace) =>
    knownIds.has(sp.id) ||
    (clients as any[]).some((c) => {
      const cn = squash(c.name);
      const sn = squash(sp.name);
      const short = squash(c.short_name ?? "");
      return (cn && cn === sn) || (short.length > 3 && sn.startsWith(short)) || (cn.length > 5 && (sn.startsWith(cn) || cn.startsWith(sn)));
    });

  let newSpaces: NewSpace[] = [];
  let spacesReason: string | undefined;
  if (!spacesOut.ok) spacesReason = spacesOut.reason;
  else {
    let team = spacesOut.spaces.filter((sp) => /team\s*connect/i.test(sp.collection ?? ""));
    if (!team.length) {
      const groups = new Set(
        spacesOut.spaces
          .filter((sp) => knownIds.has(sp.id) && sp.collectionId)
          .map((sp) => sp.collectionId as string)
      );
      if (groups.size)
        team = spacesOut.spaces.filter((sp) => sp.collectionId && groups.has(sp.collectionId));
    }
    if (!team.length)
      spacesReason =
        "could not tell the client spaces apart — the spaces list names no TEAM CONNECT group and no client here has a space link yet";
    newSpaces = team
      .filter((sp) => !claimed(sp))
      .map((sp) => {
        const found = planFor({ name: sp.name, short_name: null, plan_url: null }, plans);
        return {
          id: sp.id,
          name: sp.name,
          url: sp.url,
          plan: found ? { id: found.plan.id, name: found.plan.name, url: found.plan.url } : null,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  return { ok: true, at: new Date().toISOString(), clients: out, spaces: newSpaces, spacesReason };
}
