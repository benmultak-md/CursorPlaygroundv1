import { defineTool } from "@grok/agent-sdk/tools";
import * as z from "zod/v4";

const promiseSchema = z.object({
  text: z.string().min(1).max(500),
  owner: z.string().max(200).optional(),
  due: z.string().max(200).optional(),
  kind: z.enum(["email", "meeting", "task", "other"]).optional(),
});

type PromiseItem = {
  text: string;
  owner: string | null;
  due: string | null;
  kind: "email" | "meeting" | "task" | "other" | null;
};

type ExtractPromisesResult = {
  callId: string;
  title: string | null;
  promises: PromiseItem[];
  meetingPromised: boolean;
  draftExists: boolean;
};

function draftKey(callId: string): string {
  return `follow-up-draft:${callId}`;
}

function blankToNull(value: string | undefined): string | null {
  if (value === undefined) return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

export default defineTool({
  description:
    "Check the promises found in a Fathom call. Pass the call id and each promise. Returns the list and whether a draft already exists. Does not save a draft and does not send anything.",
  execution: "server",
  effect: "read",
  inputSchema: z.object({
    callId: z.string().min(1).max(200),
    title: z.string().max(300).optional(),
    promises: z.array(promiseSchema).max(20),
  }),
  async execute({ callId, title, promises }, ctx): Promise<ExtractPromisesResult> {
    const items = promises
      .map((promise) => ({
        text: promise.text.trim(),
        owner: blankToNull(promise.owner),
        due: blankToNull(promise.due),
        kind: promise.kind ?? null,
      }))
      .filter((promise) => promise.text !== "");
    const draftExists = (await ctx.host.kv.get(draftKey(callId))) !== undefined;
    return {
      callId,
      title: blankToNull(title),
      promises: items,
      meetingPromised: items.some((promise) => promise.kind === "meeting"),
      draftExists,
    };
  },
});
