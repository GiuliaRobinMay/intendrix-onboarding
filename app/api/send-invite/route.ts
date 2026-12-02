// POST /api/send-invite — invite a campaign's members into the client's
// community space, each via the client's own plan link. Deliberately
// unrelated to the user agreement: the invitation can always go out.
// People who already joined are skipped. Without remind, so is anyone
// this app has already invited; with remind: true, everyone still
// outside the community is written to. ?dryrun=1 only counts.

import { NextResponse } from "next/server";
import { invitationLinkProblem } from "@/lib/links";
import { fetchPlans, mightyConfigured } from "@/lib/server/mighty";
import { invitationMismatch } from "@/lib/server/community-by-client";
import { dbConfigured, getPool } from "@/lib/server/db";
import { authEnforced, getProfile, verifyUser } from "@/lib/server/auth";
import { emailConfigured, renderInviteEmail } from "@/lib/server/email";
import {
  campaignContext,
  firstNameOf,
  NEW_MEMBER_GUIDE_FILENAME,
  sendPaced,
} from "@/lib/server/onboarding";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/* eslint-disable @typescript-eslint/no-explicit-any */

export async function POST(req: Request) {
  const who = await verifyUser(req);
  if (!who.ok)
    return NextResponse.json({ ok: false, reason: "sign in first" }, { status: who.status });
  if (!dbConfigured)
    return NextResponse.json({ ok: false, reason: "no database" });
  const pool = getPool();
  if (who.userId) {
    const profile = await getProfile(pool, who.userId).catch(() => null);
    if (profile?.role !== "phoenix_admin")
      return NextResponse.json({ ok: false, reason: "Phoenix admins only" }, { status: 403 });
  } else if (authEnforced) {
    return NextResponse.json({ ok: false, reason: "sign in first" }, { status: 401 });
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, reason: "invalid body" }, { status: 400 });
  }
  const { campaignId } = body ?? {};
  if (!campaignId)
    return NextResponse.json({ ok: false, reason: "campaign required" }, { status: 400 });
  const remind = body?.remind === true;
  const dryRun =
    new URL(req.url).searchParams.get("dryrun") === "1" || body?.dryrun === true;

  const ctx = await campaignContext(pool, campaignId);
  if ("error" in ctx) return NextResponse.json({ ok: false, reason: ctx.error });
  const { campaign, from, logoUrl, guideUrl } = ctx;
  if (!campaign.invite_url)
    return NextResponse.json({
      ok: false,
      reason:
        "this client has no community invitation link yet — paste their plan link into the Invite field on the client page first",
    });
  if (invitationLinkProblem(campaign.invite_url))
    return NextResponse.json({
      ok: false,
      sent: false,
      reason: `the invitation link on the client page is wrong — ${invitationLinkProblem(campaign.invite_url)}`,
    });
  // and the community's own word: the plan in the link must be this
  // client's. Read live, because this is the moment it matters; when the
  // community cannot be read, the send goes ahead on the shape check.
  if (mightyConfigured) {
    const plans = await fetchPlans();
    if (plans.ok) {
      const { rows } = await pool
        .query(`select name, short_name, plan_url from clients where id = $1`, [
          campaign.client_id,
        ])
        .catch(() => ({ rows: [] as any[] }));
      const mismatch = rows[0]
        ? invitationMismatch(rows[0], campaign.invite_url, plans.plans)
        : null;
      if (mismatch)
        return NextResponse.json({
          ok: false,
          sent: false,
          reason: `the invitation link on the client page is wrong — ${mismatch}`,
        });
    }
  }

  // only the people put on THIS campaign's client team. A client runs
  // several programs with different people in each, so onboarding must
  // follow the campaign, never the whole company address book.
  const { rows: members } = await pool
    .query(
      `select m.* from members m
         join campaign_client_assignments a on a.member_id = m.id
        where a.campaign_id = $1
          and coalesce(m.status, 'active') = 'active'
        group by m.id
        order by m.name`,
      [campaignId]
    )
    .catch(() => ({ rows: null }));
  if (!members)
    return NextResponse.json({
      ok: false,
      reason:
        "the database is missing the onboarding update — paste the latest migration into the Supabase SQL editor first",
    });
  if (members.length === 0)
    return NextResponse.json({
      ok: false,
      reason:
        "nobody is on this campaign's client team yet — add the people taking part, then send",
    });

  const joined = members.filter((m: any) => m.community_joined_at);
  const notJoined = members.filter((m: any) => !m.community_joined_at);
  const fresh = notJoined.filter((m: any) => !m.community_invited_at);

  // A reminder goes to everyone who has not joined. It used to go only
  // to the people this app had itself recorded sending an invitation
  // to — so a client whose first invitations went out any other way had
  // nobody in that state, and the button found nobody to remind while
  // five people sat there unjoined.
  //
  // Who sent the first invitation is not the question a reminder asks.
  // The question is who is not in the community yet.
  const targets = (remind ? notJoined : fresh).filter((m: any) => m.email);
  const noEmail = (remind ? notJoined : fresh).filter((m: any) => !m.email).length;

  if (dryRun || !emailConfigured)
    return NextResponse.json({
      ok: true,
      dryRun: true,
      toSend: targets.length,
      joined: joined.length,
      // everyone still outside the community — what a reminder is for
      invited: notJoined.length,
      noEmail,
      from: `${from.name} <${from.address}>`,
      ...(emailConfigured ? {} : { reason: "email sending is not configured" }),
    });

  let sent = 0;
  let failed = 0;
  for (const m of targets) {
    const html = renderInviteEmail({
      firstName: firstNameOf(m),
      clientName: campaign.client_name,
      inviteUrl: campaign.invite_url,
      senderName: from.name,
      senderRole: from.role,
      signature: from.signature,
      logoUrl: campaign.sender_member_id ? null : logoUrl,
      reminder: remind,
    });
    const result = await sendPaced({
      from: `${from.name} <${from.address}>`,
      to: m.email,
      replyTo: from.replyTo,
      subject: remind
        ? `Still waiting for you: the ${campaign.client_name} space on Intendrix`
        : `Your access to the ${campaign.client_name} space on Intendrix`,
      html,
      attachments: [{ filename: NEW_MEMBER_GUIDE_FILENAME, path: guideUrl }],
    });
    if (result.ok) {
      await pool.query(
        `update members set community_invited_at = now() where id = $1`,
        [m.id]
      );
      sent++;
    } else failed++;
  }

  return NextResponse.json({ ok: true, sent, failed, joined: joined.length });
}
