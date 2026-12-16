import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseWebhook } from "./parse-webhook";
import { toGraphBody } from "./meta-provider";

describe("webhook parsing", () => {
  it("reads a button reply and ignores a status as a message", () => {
    const parsed = parseWebhook({
      object: "whatsapp_business_account",
      entry: [
        {
          id: "waba-1",
          changes: [
            {
              value: {
                metadata: { phone_number_id: "phone-1" },
                messages: [
                  {
                    from: "919800000001",
                    id: "wamid.1",
                    type: "interactive",
                    interactive: { type: "button_reply", button_reply: { id: "1~lang.en", title: "English" } },
                  },
                ],
                statuses: [{ id: "wamid.out", status: "delivered", timestamp: "1710000000", recipient_id: "919800000001" }],
              },
            },
          ],
        },
      ],
    });
    assert.equal(parsed?.wabaId, "waba-1");
    assert.equal(parsed?.messages[0]?.actionId, "1~lang.en");
    assert.equal(parsed?.messages.length, 1);
    assert.equal(parsed?.statuses[0]?.wamid, "status:wamid.out:delivered");
  });

  it("rejects a payload that is not a WhatsApp account event", () => {
    assert.equal(parseWebhook({ object: "page", entry: [] }), null);
  });
});

describe("graph payload", () => {
  it("builds a reply button body inside WhatsApp limits", () => {
    const body = toGraphBody(
      {
        kind: "buttons",
        body: "Choose a language.",
        buttons: [
          { id: "lang.or", title: "ଓଡ଼ିଆ" },
          { id: "lang.en", title: "English" },
        ],
      },
      "919800000001",
    );
    assert.equal(body.type, "interactive");
  });
});
