"use client";

// Every email, one line per person, searchable.
//
// The question always arrives sideways: "Todd says he never got it."
// Not which campaign, not which lesson. So this page starts from the
// person — or the company, or the address, or whatever fragment you
// have — and shows every email that went to them and what became of
// each one. Click a row and you are on that person's own mailbox.
//
// The campaign page still has the per-lesson view; this is the same
// log turned the other way round.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Copy, MailSearch, Search, SendHorizonal, X } from "lucide-react";
import { authHeaders } from "@/lib/supabase-browser";
import { PageHeader } from "@/components/ui";
import { useConfirm } from "@/components/confirm";
import { emailState, emailTodo, emailTroubled } from "@/lib/email-state";

interface Row {
  id: string;
  name: string;
  email: string;
  copy: boolean;
  memberId: string | null;
  clientId: string;
  client: string;
  campaignId: string;
  campaign: string;
  campaignCode: string;
  stepId: string | null;
  /** the campaign's timezone — the clock the email was due by */
  timezone: string;
  lesson: string;
  lessonCode: string | null;
  status: string;
  error: string | null;
  event: string | null;
  at: string | null;
  sent: boolean;
  /** refused by the engine then, sent by hand since */
  superseded: boolean;
  /** went out, went wrong, and was sent again since */
  resent: boolean;
}

type Scope = "all" | "trouble" | "notsent";

const SCOPES: Array<{ id: Scope; label: string; tip: string }> = [
  { id: "all", label: "All", tip: "Every email, newest first" },
  {
    id: "trouble",
    label: "Problems",
    tip: "Bounced, reported as spam, or refused on the way out",
  },
  { id: "notsent", label: "Not sent", tip: "Scheduled or held — nothing has left yet" },
];

// The moment in the campaign's own zone, with that zone named: an email
// due at 8:00 AM Eastern reads 8:00 AM EDT wherever you sit, not 2:00 PM
// because your browser is in Amsterdam.
const dateOf = (iso: string, tz: string) =>
  new Date(iso).toLocaleDateString("en-US", {
    timeZone: tz,
    month: "2-digit",
    day: "2-digit",
    year: "numeric",
  });
const timeOf = (iso: string, tz: string) =>
  new Date(iso).toLocaleTimeString("en-US", {
    timeZone: tz,
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  });

export default function EmailLogPage() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<Scope>("all");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [total, setTotal] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const inputRef = useRef<HTMLInputElement>(null);
  const confirm = useConfirm();
  // a send from this page reloads the list, so the new row shows up
  const [tick, setTick] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  const sendAgain = async (r: Row) => {
    if (!r.stepId || busy) return;
    const ok = await confirm({
      action: "send",
      name: `${r.lesson} to ${r.name}`,
      detail: `One email, to ${r.email}, from the campaign's sender, right now. Nobody else gets anything.`,
      verb: "Send again",
    });
    if (!ok) return;
    setBusy(r.id);
    try {
      const res = await fetch("/api/send-step", {
        method: "POST",
        headers: { "content-type": "application/json", ...(await authHeaders()) },
        body: JSON.stringify({
          campaignId: r.campaignId,
          stepId: r.stepId,
          again: r.memberId ? { memberId: r.memberId } : { shadowTo: r.email },
        }),
      });
      const out = await res.json();
      if (out.ok && (out.sent ?? 0) > 0) setTick((t) => t + 1);
      else
        setNotes((n) => ({
          ...n,
          [r.id]: out.reason ?? out.error ?? "could not send — see the new row",
        }));
      if (out.ok && (out.sent ?? 0) === 0) setTick((t) => t + 1);
    } catch {
      setNotes((n) => ({ ...n, [r.id]: "could not reach the server" }));
    } finally {
      setBusy(null);
    }
  };

  // the search runs on the server — the log is far bigger than the
  // page — a beat after you stop typing, so each keystroke is not a
  // round trip
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ q: query.trim(), scope });
        const res = await fetch(`/api/email-log?${params}`, {
          headers: await authHeaders(),
        });
        const out = await res.json();
        if (cancelled) return;
        if (out.rows) {
          setRows(out.rows);
          setTotal(out.total ?? out.rows.length);
          setErr(null);
        } else setErr(out.error ?? "could not load the emails");
      } catch {
        if (!cancelled) setErr("could not reach the server");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, query ? 250 : 0);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [query, scope, tick]);

  useEffect(() => inputRef.current?.focus(), []);

  const shown = rows?.length ?? 0;

  return (
    <>
      <PageHeader
        title="Email log"
        subtitle="Every email that went to a person, newest first. Search a name, an address, a company, a campaign or a lesson."
      />

      {/* search + scope on one line, with the count on the far side */}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative min-w-72 flex-1 sm:max-w-md">
          <Search
            size={14}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-mist"
          />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Who are you looking for?"
            className="h-9 w-full rounded-md border border-white/10 bg-navy/60 pl-9 pr-8 text-sm focus:border-white/30 focus:outline-none"
          />
          {query && (
            <button
              onClick={() => {
                setQuery("");
                inputRef.current?.focus();
              }}
              data-tip="Clear"
              className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer rounded p-0.5 text-mist hover:text-paper"
            >
              <X size={13} />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1 rounded-md border border-white/10 p-0.5">
          {SCOPES.map((s) => (
            <button
              key={s.id}
              data-tip={s.tip}
              onClick={() => setScope(s.id)}
              className={`cursor-pointer rounded px-2.5 py-1 text-xs font-semibold transition-colors ${
                scope === s.id
                  ? "brand-gradient-soft text-paper"
                  : "text-mist hover:text-paper"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        <p className="ml-auto text-xs text-mist">
          {loading
            ? "Looking…"
            : total > shown
              ? `Showing the newest ${shown} of ${total.toLocaleString("en-US")} — narrow the search to see the rest`
              : `${shown} email${shown === 1 ? "" : "s"}`}
        </p>
      </div>

      {err ? (
        <div className="card p-10 text-center text-sm text-mist">{err}</div>
      ) : rows && rows.length === 0 ? (
        <div className="card flex flex-col items-center gap-2 p-12 text-center">
          <MailSearch size={22} className="text-mist/50" />
          <p className="text-sm text-mist">
            {query
              ? `Nothing sent to anyone matching "${query}".`
              : scope === "trouble"
                ? "No bounces, no spam reports, nothing refused."
                : scope === "notsent"
                  ? "Nothing waiting to go out."
                  : "No emails have been sent yet."}
          </p>
        </div>
      ) : (
        <div className="card overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/8 text-[11px] font-semibold text-mist">
                <th className="px-4 py-2.5 font-semibold">When</th>
                <th className="px-3 py-2.5 font-semibold">Who</th>
                <th className="px-3 py-2.5 font-semibold">Client</th>
                <th className="px-3 py-2.5 font-semibold">Campaign</th>
                <th className="px-3 py-2.5 font-semibold">Lesson</th>
                <th className="px-4 py-2.5 font-semibold">What happened</th>
                <th className="px-3 py-2.5 font-semibold">What to do</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {(rows ?? []).map((r) => {
                const st = emailState(r);
                const trouble = emailTroubled(r);
                const todo = emailTodo(r);
                // the name is the way into one person's full mailbox;
                // a copy to a shadow address has no person behind it
                const who = r.memberId ? (
                  <Link
                    href={`/members/${r.memberId}`}
                    className="font-bold hover:underline"
                  >
                    {r.name}
                  </Link>
                ) : (
                  <span className="font-bold">{r.name}</span>
                );
                return (
                  <tr
                    key={r.id}
                    onClick={() => r.memberId && router.push(`/members/${r.memberId}`)}
                    className={`transition-colors hover:bg-white/4 ${
                      r.memberId ? "cursor-pointer" : ""
                    }`}
                  >
                    <td className="whitespace-nowrap px-4 py-2.5 align-top">
                      {r.at ? (
                        <>
                          <span className="block font-semibold">{dateOf(r.at, r.timezone)}</span>
                          <span className="block text-[11px] text-mist">{timeOf(r.at, r.timezone)}</span>
                        </>
                      ) : (
                        <span className="text-mist">—</span>
                      )}
                    </td>
                    <td className="min-w-0 px-3 py-2.5 align-top">
                      <span className="flex items-center gap-1.5">
                        {who}
                        {r.copy && (
                          <span
                            data-tip="A copy, sent to the address that follows everything"
                            className="inline-flex items-center gap-0.5 rounded bg-white/8 px-1 text-[10px] font-semibold text-mist"
                          >
                            <Copy size={9} /> copy
                          </span>
                        )}
                      </span>
                      <span className="block truncate text-[11px] text-mist">{r.email}</span>
                    </td>
                    <td className="px-3 py-2.5 align-top">
                      <Link
                        href={`/clients/${r.clientId}`}
                        onClick={(e) => e.stopPropagation()}
                        className="font-semibold hover:underline"
                      >
                        {r.client}
                      </Link>
                    </td>
                    <td className="px-3 py-2.5 align-top">
                      <Link
                        href={`/campaigns/${r.campaignId}`}
                        onClick={(e) => e.stopPropagation()}
                        className="hover:underline"
                      >
                        {r.campaign}
                      </Link>
                    </td>
                    <td className="px-3 py-2.5 align-top">{r.lesson}</td>
                    <td className="px-4 py-2.5 align-top">
                      <span
                        data-tip={st.tip}
                        className={`inline-flex items-center gap-1.5 font-semibold ${
                          r.superseded ? "opacity-50" : ""
                        }`}
                        style={{ color: st.color }}
                      >
                        <span
                          aria-hidden
                          className="size-1.5 rounded-full"
                          style={{ backgroundColor: st.color }}
                        />
                        {st.text}
                      </span>
                      {(trouble || r.status === "held") && r.error && (
                        <span className="block max-w-72 truncate text-[11px] text-mist">
                          {r.error}
                        </span>
                      )}
                      {r.superseded && (
                        <span
                          data-tip="The engine refused it then; somebody sent it by hand afterwards — see the sent row"
                          className="mt-0.5 inline-block rounded bg-white/8 px-1.5 text-[10px] font-semibold text-mist"
                        >
                          sent later by hand
                        </span>
                      )}
                      {r.resent && (
                        <span
                          data-tip="It went wrong, and was sent again afterwards — see the newer row"
                          className="mt-0.5 inline-block rounded bg-white/8 px-1.5 text-[10px] font-semibold text-mist"
                        >
                          sent again later
                        </span>
                      )}
                    </td>
                    <td
                      className="px-3 py-2.5 align-top"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {todo && (
                        <>
                          <span className="block max-w-64 text-[11px] leading-snug text-mist">
                            {todo.text}
                          </span>
                          <span className="mt-1.5 flex flex-wrap items-center gap-2">
                            {todo.fixAddress && (
                              <Link
                                href={r.memberId ? `/members/${r.memberId}` : `/clients/${r.clientId}`}
                                className="text-[11px] font-semibold text-paper hover:underline"
                              >
                                Open their row &rarr;
                              </Link>
                            )}
                            {todo.again && r.stepId && (
                              <button
                                onClick={() => sendAgain(r)}
                                disabled={busy === r.id}
                                data-tip={`Send this lesson to ${r.email} once more, now`}
                                className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-white/10 px-2 py-1 text-[11px] font-semibold text-mist transition-colors hover:border-white/25 hover:text-paper disabled:opacity-50"
                              >
                                <SendHorizonal size={11} />
                                {busy === r.id ? "Sending…" : "Send again"}
                              </button>
                            )}
                          </span>
                          {notes[r.id] && (
                            <span className="mt-1 block max-w-64 text-[11px] text-[#ff7a55]">
                              {notes[r.id]}
                            </span>
                          )}
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
