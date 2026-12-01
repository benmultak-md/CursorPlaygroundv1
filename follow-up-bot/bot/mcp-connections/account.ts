import { defineConnection } from "@grok/agent-sdk/connections";

// Declared only. This version does not call HubSpot, Gmail, or Calendar.
export default defineConnection({
  description: "HubSpot, Gmail, and Google Calendar from the Cursor account.",
  cursorAccount: true,
  servers: ["HubSpot", "Gmail", "Google Calendar"],
  advertiseTools: true,
  optional: true,
});
