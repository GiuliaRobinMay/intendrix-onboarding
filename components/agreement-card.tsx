"use client";

// The user agreement, editable: the words every member reads and
// accepts on their personal page. Saving gives the text today's date as
// its version, and every acceptance from then on records that version,
// so a signature always says which text the person saw.

import { useEffect, useState } from "react";
import { ExternalLink, ScrollText } from "lucide-react";
import { GhostButton, GradientButton } from "@/components/ui";
import { useData } from "@/lib/state";
import { AGREEMENT_TEXT, AGREEMENT_TITLE, AGREEMENT_VERSION } from "@/lib/agreement";

const today = () => new Date().toISOString().slice(0, 10);

export function AgreementCard() {
  const { settings, dispatch } = useData();
  const savedText = (settings.agreementText ?? "").trim();
  const custom = savedText !== "";
  const current = {
    title: custom ? (settings.agreementTitle ?? "").trim() || AGREEMENT_TITLE : AGREEMENT_TITLE,
    text: custom ? savedText : AGREEMENT_TEXT,
    version: custom ? (settings.agreementVersion ?? "").trim() || AGREEMENT_VERSION : AGREEMENT_VERSION,
  };

  const [title, setTitle] = useState(current.title);
  const [text, setText] = useState(current.text);
  const [saved, setSaved] = useState(false);
  // what is saved can change under us (another tab, a reload)
  useEffect(() => {
    setTitle(current.title);
    setText(current.text);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current.title, current.text]);

  const dirty = title.trim() !== current.title || text.trim() !== current.text;

  const save = () => {
    if (!text.trim()) return;
    dispatch({ type: "setSetting", key: "agreementTitle", value: title.trim() });
    dispatch({ type: "setSetting", key: "agreementText", value: text.trim() });
    dispatch({ type: "setSetting", key: "agreementVersion", value: today() });
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  };
  const reset = () => {
    dispatch({ type: "setSetting", key: "agreementTitle", value: "" });
    dispatch({ type: "setSetting", key: "agreementText", value: "" });
    dispatch({ type: "setSetting", key: "agreementVersion", value: "" });
  };

  return (
    <section className="card p-5 xl:col-span-2">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold">
            <ScrollText size={17} className="text-mist" /> User agreement
          </h2>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-mist">
            The text every member reads and accepts on their personal page.
            Change it here and the page changes with it. Saving stamps the
            text with today&rsquo;s date as its version; every acceptance
            records the version the person saw.
          </p>
        </div>
        <a
          href="/agree/preview"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 rounded-md border border-white/10 px-2.5 py-1.5 text-xs text-mist transition-colors hover:border-white/25 hover:text-paper"
        >
          <ExternalLink size={12} /> Open the page
        </a>
      </div>

      <p className="mt-3 text-xs text-mist">
        Version <span className="font-semibold text-paper">{current.version}</span>
        {custom ? " · written here in Settings" : " · the built-in text"}
      </p>

      <label className="mt-4 block">
        <span className="text-[11px] font-medium text-mist">Title</span>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="mt-1 w-full max-w-xl rounded-md border border-white/10 bg-navy/60 px-2.5 py-2 text-sm font-semibold focus:border-white/30 focus:outline-none"
        />
      </label>
      <label className="mt-3 block">
        <span className="text-[11px] font-medium text-mist">Text</span>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={18}
          spellCheck={false}
          className="mt-1 w-full rounded-md border border-white/10 bg-navy/60 px-3 py-2.5 text-xs leading-relaxed focus:border-white/30 focus:outline-none"
        />
        <span className="mt-1 block text-[11px] text-mist">
          Plain text. A blank line starts a new paragraph. The page shows it
          exactly like this.
        </span>
      </label>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <GradientButton
          onClick={save}
          disabled={!dirty || !text.trim()}
          tip={dirty ? "Publish this text and give it today's date as its version" : "No change to save"}
        >
          {saved ? "Saved — the page shows it" : "Save as the new version"}
        </GradientButton>
        {custom && (
          <GhostButton onClick={reset} tip="Drop the text written here and show the built-in text again">
            Back to the built-in text
          </GhostButton>
        )}
      </div>
    </section>
  );
}
