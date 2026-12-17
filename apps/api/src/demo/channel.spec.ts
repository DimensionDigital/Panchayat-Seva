import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MemorySessionRepository } from "../session/session-repository";
import { MemoryStore } from "../store/memory-store";
import { ConversationService } from "../workflow/conversation";
import { renderRegistry, submitRegistry } from "../workflow/actions";
import { workflowDefinitions } from "../workflow/definitions";
import { WorkflowEngine } from "../workflow/engine";
import { isDemoChannelId, isWhatsAppWaId, newDemoChannelId } from "./channel-id";

describe("browser demonstration identity", () => {
  it("accepts only server-shaped demonstration identities", () => {
    const id = newDemoChannelId("0123456789abcdef0123456789abcdef");
    assert.equal(isDemoChannelId(id), true);
    assert.equal(isWhatsAppWaId(id), false);
    assert.equal(isDemoChannelId("919800000001"), false);
    assert.equal(isWhatsAppWaId("919800000001"), true);
  });

  it("runs the existing conversation engine for a demonstration identity", async () => {
    const waId = newDemoChannelId("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
    const store = new MemoryStore(["919800000001"]);
    const chat = new ConversationService(
      store,
      new MemorySessionRepository(),
      new WorkflowEngine(workflowDefinitions, submitRegistry, renderRegistry),
    );
    const opened = await chat.handle({ waId, input: { kind: "text", text: "Hi" } });
    assert.ok(opened.length > 0);
    const english = opened.flatMap((item) => item.buttons ?? []).find((item) => item.id.endsWith("~lang.en"));
    assert.ok(english);
    const next = await chat.handle({ waId, input: { kind: "action", actionId: english!.id } });
    assert.match(next.map((item) => item.body).join("\n"), /agree|notice|demonstration/i);
  });

  it("does not treat a WhatsApp number as a demonstration channel", async () => {
    const store = new MemoryStore(["919800000001"]);
    const denied = await store.getTesterBinding("dch_not-a-valid-id");
    assert.equal(denied, null);
    const phone = await store.getTesterBinding("919800000099");
    assert.equal(phone, null);
  });
});
