"use client";

// Where a client is, and where their people go: the state that decides
// the sending timezone, the Mighty Networks space, and the invitation
// link their team joins through.
//
// These belong to the client, not to one campaign — so the same card
// appears on the client page and on every campaign of theirs, filled in
// from the same place. Type it once, it is there everywhere.

import { Copy, ExternalLink, TriangleAlert } from "lucide-react";
import { invitationLinkProblem, planLinkProblem, spaceLinkProblem } from "@/lib/links";
import { EditableText } from "@/components/editable";
import { US_STATES } from "@/lib/us-states";
import { useData } from "@/lib/state";
import type { Client } from "@/lib/types";

export function ClientFactsCard({
  client,
}: {
  client: Client;
  /** kept so campaign pages can keep saying whose details these are */
  fromCampaign?: boolean;
}) {
  const { dispatch } = useData();
  const patch = (p: Parameters<typeof dispatch>[0] extends never ? never : any) =>
    dispatch({ type: "updateClient", clientId: client.id, patch: p });

  const label = "w-24 shrink-0 text-[11px] font-medium text-mist";

  return (
    <section className="card p-4">
      <h2 className="mb-3 text-base font-bold">
        Location, website, space, plan and invitation link
      </h2>

      {/* one under the other: four short facts read faster in a column
          than spread over two, and the card stays short */}
      <div className="flex flex-col gap-2.5">
        {/* where they are, on one line: the city they'd say, the state
            that sets the clock */}
        <div className="flex items-center gap-2.5">
          <span className={label}>Location</span>
          <EditableText
            value={client.city ?? ""}
            placeholder="City, e.g. Ann Arbor"
            onCommit={(v) => patch({ city: v.trim() })}
            className="text-xs"
          />
          <select
            data-tip="The client's US state — new campaigns default to its timezone, so emails land at 8:00 AM in their own morning"
            value={client.state ?? ""}
            onChange={(e) => patch({ state: e.target.value })}
            className={`w-44 shrink-0 cursor-pointer rounded-md border bg-navy/60 px-2 py-1.5 text-xs font-semibold focus:outline-none ${
              client.state
                ? "border-white/12 focus:border-white/40"
                : "border-[#eb320f]/70 bg-[#eb320f]/8 focus:border-[#ff7a55]"
            }`}
          >
            <option value="">— state —</option>
            {US_STATES.map((st) => (
              <option key={st.code} value={st.code}>
                {st.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2.5">
          <span className={label}>Website</span>
          <EditableText
            value={client.website ?? ""}
            placeholder="e.g. www.example.org"
            onCommit={(v) => patch({ website: v.trim() })}
            className="text-xs"
          />
          {client.website && (
            <a
              data-tip="Open the client's website"
              href={/^https?:\/\//i.test(client.website) ? client.website : `https://${client.website}`}
              target="_blank"
              rel="noreferrer"
              className="shrink-0 text-mist hover:text-paper"
            >
              <ExternalLink size={13} />
            </a>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          <span className={label}>Space</span>
          <EditableText
            value={client.spaceUrl ?? ""}
            placeholder="Paste the space URL…"
            invalid={!client.spaceUrl}
            onCommit={(v) => patch({ spaceUrl: v.trim() })}
            className="text-xs text-mist"
          />
          {client.spaceUrl && (
            <a
              data-tip="Open the client's space in Mighty Networks"
              href={client.spaceUrl}
              target="_blank"
              rel="noreferrer"
              className="shrink-0 text-mist hover:text-paper"
            >
              <ExternalLink size={13} />
            </a>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          <span className={label}>Plan</span>
          <EditableText
            value={client.planUrl ?? ""}
            placeholder="Paste the plan URL…"
            invalid={!client.planUrl}
            onCommit={(v) => patch({ planUrl: v.trim() })}
            className="text-xs text-mist"
          />
          {client.planUrl && (
            <a
              data-tip="Open the client's plan in Mighty Networks — the access rule behind the invitation"
              href={client.planUrl}
              target="_blank"
              rel="noreferrer"
              className="shrink-0 text-mist hover:text-paper"
            >
              <ExternalLink size={13} />
            </a>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          <span className={label}>Invitation link</span>
          <EditableText
            value={client.inviteUrl ?? ""}
            placeholder="Paste the plan invitation link…"
            invalid={!client.inviteUrl}
            onCommit={(v) => patch({ inviteUrl: v.trim() })}
            className="text-xs text-mist"
          />
          {client.inviteUrl && (
            <button
              data-tip="Copy the invitation link to send it by email"
              onClick={() => navigator.clipboard?.writeText(client.inviteUrl!)}
              className="shrink-0 cursor-pointer rounded-md border border-white/10 p-1 text-mist transition-colors hover:border-white/25 hover:text-paper"
            >
              <Copy size={11} />
            </button>
          )}
        </div>

        {/* the two things worth saying out loud, and only when true */}
        {!client.state && (
          <p className="flex items-center gap-1.5 text-[11px] font-semibold text-[#ff7a55]">
            <TriangleAlert size={12} className="shrink-0" />
            No state — new campaigns fall back to Eastern time.
          </p>
        )}
        {!client.inviteUrl && (
          <p className="flex items-center gap-1.5 text-[11px] font-semibold text-[#ff7a55]">
            <TriangleAlert size={12} className="shrink-0" />
            Without this nobody can be invited into the community.
          </p>
        )}
        {/* a link of the wrong kind is worse than none: it sends a whole
            team to the wrong door, so each one is read and named */}
        {[
          ["Invitation link", invitationLinkProblem(client.inviteUrl)],
          ["Space link", spaceLinkProblem(client.spaceUrl)],
          ["Plan link", planLinkProblem(client.planUrl)],
        ]
          .filter(([, problem]) => problem)
          .map(([field, problem]) => (
            <p
              key={field}
              className="flex items-start gap-1.5 text-[11px] font-semibold text-[#ff7a55]"
            >
              <TriangleAlert size={12} className="mt-0.5 shrink-0" />
              <span>
                {field}: {problem}
              </span>
            </p>
          ))}
      </div>
    </section>
  );
}
