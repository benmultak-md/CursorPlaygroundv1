import { supportsKvCas, type JsonValue } from "@grok/agent-sdk";
import { defineTool } from "@grok/agent-sdk/tools";
import * as z from "zod/v4";

const emailSchema = z.object({
  to: z.array(z.string().min(1).max(320)).max(20),
  subject: z.string().min(1).max(200),
  body: z.string().min(1).max(8000),
});

const inviteSchema = z.object({
  title: z.string().min(1).max(200),
  start: z.string().min(1).max(80),
  end: z.string().min(1).max(80),
  attendees: z.array(z.string().min(1).max(320)).max(20),
  description: z.string().max(4000).optional(),
});

const noteSchema = z.object({
  body: z.string().min(1).max(4000),
  contactEmail: z.string().max(320).optional(),
});

type EmailDraft = {
  to: string[];
  subject: string;
  body: string;
};

type InviteDraft = {
  title: string;
  start: string;
  end: string;
  attendees: string[];
  description: string | null;
};

type NoteDraft = {
  body: string;
  contactEmail: string | null;
};

type StoredDraft = {
  callId: string;
  status: "pending_approval";
  email: EmailDraft;
  invite: InviteDraft | null;
  hubspotNote: NoteDraft;
  createdAt: string;
};

type DraftFollowupResult = {
  created: boolean;
  callId: string;
  status: "pending_approval";
  email: EmailDraft | null;
  invite: InviteDraft | null;
  hubspotNote: NoteDraft | null;
};

function draftKey(callId: string): string {
  return `follow-up-draft:${callId}`;
}

function isRecord(value: JsonValue | undefined): value is { [key: string]: JsonValue } {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStringArray(value: JsonValue | undefined): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function readEmail(value: JsonValue | undefined): EmailDraft | undefined {
  if (!isRecord(value) || !isStringArray(value.to)) return undefined;
  if (typeof value.subject !== "string" || typeof value.body !== "string") return undefined;
  return { to: value.to, subject: value.subject, body: value.body };
}

function readInvite(value: JsonValue | undefined): InviteDraft | null | undefined {
  if (value === null) return null;
  if (!isRecord(value) || !isStringArray(value.attendees)) return undefined;
  if (typeof value.title !== "string" || typeof value.start !== "string" || typeof value.end !== "string") {
    return undefined;
  }
  return {
    title: value.title,
    start: value.start,
    end: value.end,
    attendees: value.attendees,
    description: typeof value.description === "string" ? value.description : null,
  };
}

function readNote(value: JsonValue | undefined): NoteDraft | undefined {
  if (!isRecord(value) || typeof value.body !== "string") return undefined;
  return {
    body: value.body,
    contactEmail: typeof value.contactEmail === "string" ? value.contactEmail : null,
  };
}

function readStored(value: JsonValue | undefined): StoredDraft | undefined {
  if (!isRecord(value) || value.status !== "pending_approval" || typeof value.callId !== "string") {
    return undefined;
  }
  if (typeof value.createdAt !== "string") return undefined;
  const email = readEmail(value.email);
  const invite = readInvite(value.invite);
  const hubspotNote = readNote(value.hubspotNote);
  if (email === undefined || invite === undefined || hubspotNote === undefined) return undefined;
  return { callId: value.callId, status: "pending_approval", email, invite, hubspotNote, createdAt: value.createdAt };
}

function toJson(draft: StoredDraft): JsonValue {
  return {
    callId: draft.callId,
    status: draft.status,
    createdAt: draft.createdAt,
    email: {
      to: [...draft.email.to],
      subject: draft.email.subject,
      body: draft.email.body,
    },
    invite:
      draft.invite === null
        ? null
        : {
            title: draft.invite.title,
            start: draft.invite.start,
            end: draft.invite.end,
            attendees: [...draft.invite.attendees],
            description: draft.invite.description,
          },
    hubspotNote: {
      body: draft.hubspotNote.body,
      contactEmail: draft.hubspotNote.contactEmail,
    },
  };
}

function present(draft: StoredDraft, created: boolean): DraftFollowupResult {
  return {
    created,
    callId: draft.callId,
    status: draft.status,
    email: draft.email,
    invite: draft.invite,
    hubspotNote: draft.hubspotNote,
  };
}

function blocked(callId: string): DraftFollowupResult {
  return {
    created: false,
    callId,
    status: "pending_approval",
    email: null,
    invite: null,
    hubspotNote: null,
  };
}

export default defineTool({
  description:
    "Store one follow-up draft for a Fathom call id: an email, an optional calendar invite, and a HubSpot note. The same call id returns the first draft and does not store a second. Does not send mail, create a calendar event, or write HubSpot.",
  execution: "server",
  effect: "idempotent",
  inputSchema: z.object({
    callId: z.string().min(1).max(200),
    email: emailSchema,
    invite: inviteSchema.optional(),
    hubspotNote: noteSchema,
  }),
  async execute(input, ctx): Promise<DraftFollowupResult> {
    const key = draftKey(input.callId);
    const raw = await ctx.host.kv.get(key);
    const existing = readStored(raw);
    if (existing !== undefined) return present(existing, false);
    if (raw !== undefined) return blocked(input.callId);

    const draft: StoredDraft = {
      callId: input.callId,
      status: "pending_approval",
      email: input.email,
      invite:
        input.invite === undefined
          ? null
          : {
              title: input.invite.title,
              start: input.invite.start,
              end: input.invite.end,
              attendees: input.invite.attendees,
              description: input.invite.description ?? null,
            },
      hubspotNote: {
        body: input.hubspotNote.body,
        contactEmail: input.hubspotNote.contactEmail ?? null,
      },
      createdAt: ctx.now().toISOString(),
    };

    if (supportsKvCas(ctx.host.kv)) {
      const wrote = await ctx.host.kv.putIfAbsent(key, toJson(draft));
      if (!wrote.ok) {
        const winner = readStored(wrote.current?.value);
        return winner === undefined ? blocked(input.callId) : present(winner, false);
      }
      return present(draft, true);
    }

    await ctx.host.kv.put(key, toJson(draft));
    const stored = readStored(await ctx.host.kv.get(key));
    if (stored !== undefined && stored.createdAt !== draft.createdAt) return present(stored, false);
    return present(draft, true);
  },
});
