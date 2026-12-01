import { defineAgent } from "@grok/agent-sdk";

export default defineAgent({
  description:
    "After a Fathom call, draft a follow-up email, a calendar invite when a meeting was promised, and a HubSpot note. A person approves before anything is sent.",
  model: {
    id: "grok-4.7",
    params: [
      { id: "reasoning_effort", value: "high" },
      { id: "fast", value: "true" },
    ],
  },
});
