// The agreement as it stands: the words the team wrote in Settings, or
// the built-in text when they have not.
//
// The version travels with every signature, so a signature always
// proves which text was on the screen. Saving a new text in Settings
// gives it the date of that day as its version; older signatures keep
// the version their person actually saw.

import type { Pool } from "pg";
import { AGREEMENT_TEXT, AGREEMENT_TITLE, AGREEMENT_VERSION } from "@/lib/agreement";

export interface AgreementCopy {
  title: string;
  text: string;
  version: string;
  /** true when the words come from Settings, not from the code */
  custom: boolean;
}

export const BUILT_IN_AGREEMENT: AgreementCopy = {
  title: AGREEMENT_TITLE,
  text: AGREEMENT_TEXT,
  version: AGREEMENT_VERSION,
  custom: false,
};

export async function currentAgreement(pool: Pool): Promise<AgreementCopy> {
  const { rows } = await pool
    .query<{ key: string; value: string }>(
      `select key, value from app_settings
        where key in ('agreementTitle', 'agreementText', 'agreementVersion')`
    )
    .catch(() => ({ rows: [] as { key: string; value: string }[] }));
  const got = new Map(rows.map((r) => [r.key, r.value]));
  const text = (got.get("agreementText") ?? "").trim();
  if (!text) return BUILT_IN_AGREEMENT;
  return {
    title: (got.get("agreementTitle") ?? "").trim() || AGREEMENT_TITLE,
    text,
    version: (got.get("agreementVersion") ?? "").trim() || AGREEMENT_VERSION,
    custom: true,
  };
}
