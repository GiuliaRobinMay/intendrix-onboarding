// What happened to one email, in one word.
//
// Two facts decide it: what our own send log recorded (scheduled, sent,
// failed, held) and what the provider reported afterwards (delivered,
// opened, clicked, bounced, complained). The provider only has an
// opinion once we actually handed the email over, so a row that says
// "sent" defers to the provider and everything else speaks for itself.
//
// One table, used everywhere an email's state is shown, because the
// same email described two ways in two places is how you end up
// arguing with a client about whether it arrived.

export interface EmailState {
  text: string;
  color: string;
  tip: string;
}

export const EMAIL_STATE: Record<string, EmailState> = {
  clicked: {
    text: "clicked",
    color: "var(--tone-green)",
    tip: "Delivered, opened, and a link was clicked",
  },
  opened: { text: "opened", color: "var(--tone-green)", tip: "Delivered and opened" },
  delivered: {
    text: "delivered",
    color: "var(--color-mist)",
    tip: "Accepted by their mail server — no sign of it being opened yet",
  },
  delivery_delayed: {
    text: "delayed",
    color: "var(--tone-yellow)",
    tip: "Their mail server is holding it — usually it still arrives",
  },
  bounced: {
    text: "bounced",
    color: "#ff7a55",
    tip: "Refused by their mail server — the address is wrong or closed",
  },
  complained: {
    text: "marked as spam",
    color: "#ff7a55",
    tip: "They reported it as spam — stop sending to this address",
  },
  failed: { text: "failed", color: "#ff7a55", tip: "It never left — see the reason" },
  held: { text: "held", color: "var(--tone-yellow)", tip: "Waiting, not sent yet" },
  scheduled: { text: "scheduled", color: "var(--color-mist)", tip: "Still ahead" },
  sent: {
    text: "sent",
    color: "var(--color-mist)",
    tip: "Handed to the provider — no delivery report yet",
  },
};

export function emailState(r: {
  status: string;
  event?: string | null;
  error?: string | null;
}): EmailState {
  if (r.status === "sent") return EMAIL_STATE[r.event ?? "sent"] ?? EMAIL_STATE.sent;
  return (
    EMAIL_STATE[r.status] ?? {
      text: r.status,
      color: "#ff7a55",
      tip: r.error ?? r.status,
    }
  );
}

/** Did this one go wrong — refused, bounced, or reported as spam? */
export const emailTroubled = (r: { status: string; event?: string | null }) =>
  r.status === "failed" ||
  ["bounced", "complained", "failed"].includes(r.event ?? "");

/** What a person should do about this email, if anything. */
export interface EmailTodo {
  text: string;
  /** offer the Send again button */
  again: boolean;
  /** the address is the problem — point at the person's row first */
  fixAddress: boolean;
}

/** A bounce the mail service calls permanent, or words that mean the
 *  address itself is wrong: sending again changes nothing until the
 *  address is corrected. */
const ADDRESS_IS_WRONG =
  /permanent|hard bounce|5\.1\.[01]|5\.4\.1|does not exist|no such user|not exist|unknown (user|recipient|address)|invalid (address|recipient|mailbox)|recipient rejected|no mailbox|suppress|on the suppression/i;

export function emailTodo(r: {
  status: string;
  event?: string | null;
  error?: string | null;
  resent?: boolean;
  superseded?: boolean;
}): EmailTodo | null {
  if (r.resent || r.superseded) return null;
  const why = r.error ?? "";
  if (r.status === "sent") {
    if (r.event === "bounced")
      return !why.trim()
        ? {
            text: "Bounced, reason not recorded. Send again; if it bounces again, correct the address.",
            again: true,
            fixAddress: false,
          }
        : ADDRESS_IS_WRONG.test(why)
        ? {
            text: "The address is wrong or closed. Correct it on their row, then send again.",
            again: true,
            fixAddress: true,
          }
        : {
            text: "Bounced for a reason that can pass (full mailbox, their server was down). Send again.",
            again: true,
            fixAddress: false,
          };
    if (r.event === "complained")
      return {
        text: "They reported it as spam. Do not send to this address again; take them off the list or ask them first.",
        again: false,
        fixAddress: false,
      };
    if (r.event === "failed")
      return { text: "The mail service could not deliver it. Send again.", again: true, fixAddress: false };
    return null;
  }
  if (r.status === "failed")
    return /no email address/i.test(why)
      ? { text: "No address on their row. Add it, then send again.", again: true, fixAddress: true }
      : { text: "It never left. Send again.", again: true, fixAddress: false };
  if (r.status === "held")
    return {
      text: "The engine did not send it. Send it from here, or from the lesson with Send to everyone now.",
      again: true,
      fixAddress: false,
    };
  return null;
}
