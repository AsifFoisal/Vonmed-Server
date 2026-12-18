import "../helpers/env";
import test from "node:test";
import assert from "node:assert/strict";

let ai: typeof import("../../src/services/ai.service");
let validator: typeof import("../../src/validators/ai.validator");
let domain: typeof import("../../src/types/domain");

test.before(async () => {
  ai = await import("../../src/services/ai.service");
  validator = await import("../../src/validators/ai.validator");
  domain = await import("../../src/types/domain");
});

test("parseModelOutput accepts strict, fenced and prose-wrapped JSON", () => {
  const { parseModelOutput } = ai.__test;

  assert.deepEqual(
    parseModelOutput(
      JSON.stringify({
        reply: "Please consult a cardiologist.",
        departmentSlugs: ["Cardiology", "cardiology", "general-medicine"],
        urgency: "high",
      })
    ),
    {
      reply: "Please consult a cardiologist.",
      departmentSlugs: ["cardiology", "general-medicine"],
      urgency: "high",
    }
  );

  const fenced = parseModelOutput(
    '```json\n{"reply":"Hydrate and rest.","departmentSlugs":["general-medicine"],"urgency":"low"}\n```'
  );
  assert.equal(fenced?.reply, "Hydrate and rest.");

  const prose = parseModelOutput(
    'Here is the JSON:\n{"reply":"See a dermatologist.","departmentSlugs":["dermatology"],"urgency":"medium"}\nThanks.'
  );
  assert.equal(prose?.urgency, "medium");
  assert.deepEqual(prose?.departmentSlugs, ["dermatology"]);
});

test("parseModelOutput rejects malformed or incomplete outputs", () => {
  const { parseModelOutput } = ai.__test;
  assert.equal(parseModelOutput("not json at all"), null);
  assert.equal(parseModelOutput("[]"), null);
  assert.equal(parseModelOutput(JSON.stringify({ reply: "", departmentSlugs: [], urgency: "low" })), null);
  assert.equal(
    parseModelOutput(JSON.stringify({ reply: "Hello", departmentSlugs: [], urgency: "urgent" })),
    null
  );
  assert.equal(
    parseModelOutput(JSON.stringify({ reply: "Hello", urgency: "low" }))?.urgency,
    "low"
  );
  assert.equal(parseModelOutput(undefined), null);
});

test("reply length is defensively capped at 180 words", () => {
  const { parseModelOutput, limitWords } = ai.__test;
  const longReply = Array.from({ length: 220 }, (_, index) => `word${index + 1}`).join(" ");
  const parsed = parseModelOutput(
    JSON.stringify({ reply: longReply, departmentSlugs: ["general-medicine"], urgency: "low" })
  );
  assert.ok(parsed);
  const words = parsed.reply.split(/\s+/);
  assert.equal(words.length, 180);
  assert.ok(parsed.reply.endsWith("…"));
  assert.equal(limitWords("short reply", 180), "short reply");
});

test("deterministic emergency pre-check escalates red flags before the LLM", () => {
  const { detectEmergency, EMERGENCY_REPLY } = ai.__test;

  assert.ok(detectEmergency("I have severe chest pain and sweating")?.includes("cardiology"));
  assert.ok(detectEmergency("My mother is having slurred speech and face drooping")?.includes("neurology"));
  assert.ok(detectEmergency("My father can't breathe properly")?.includes("general-medicine"));
  assert.ok(detectEmergency("I feel like I might overdose on my pills")?.includes("general-medicine"));

  assert.equal(detectEmergency("I have had a mild headache for two days"), null);
  assert.equal(detectEmergency("Which department treats acne?"), null);

  assert.match(EMERGENCY_REPLY, /999/);
  assert.match(EMERGENCY_REPLY, /112/);
  assert.ok(EMERGENCY_REPLY.split(/\s+/).length <= 180);
});

test("AI API copy and fallback match the contract", () => {
  assert.match(validator.FALLBACK_AI_REPLY, /General Medicine/);
  assert.equal(validator.FALLBACK_AI_DEPARTMENT_SLUG, "general-medicine");
  assert.equal(
    domain.MESSAGES.AI_DISCLAIMER,
    "Vonmed AI provides general guidance only. It is not a diagnosis or a substitute for professional medical advice. In an emergency, call 999."
  );
});
