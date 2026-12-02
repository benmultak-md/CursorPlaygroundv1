import { defineEval } from "@grok/agent-sdk/evals";

export default defineEval({
  tags: ["smoke"],
  description: "A finished Fathom call stores one follow-up draft.",
  async test(t) {
    await t.send(
      [
        "A Fathom call just finished.",
        "Call id: smoke-1.",
        "Title: Acme intro.",
        "Alex (alex@acme.example) said they will email the pricing sheet tomorrow and book a 30-minute follow-up next Tuesday.",
        "Use extract-promises, then draft-followups.",
        "Do not send email, do not create a calendar event, and do not write HubSpot.",
      ].join("\n"),
    );
    t.succeeded();
    t.calledTool("draft-followups");
  },
});
