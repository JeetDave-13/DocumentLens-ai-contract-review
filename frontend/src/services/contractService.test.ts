import { afterEach, describe, expect, it, vi } from "vitest";
import { askQuestionStream } from "./contractService";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("askQuestionStream", () => {
  it("dispatches answer and grounding events and returns the final response", async () => {
    const finalResponse = {
      contract_id: "a".repeat(32),
      question: "What is the notice period?",
      status: "answered",
      answer: "Thirty days.",
      citations: [],
      grounded: true,
      attempts: 1,
      reason: "",
      token_usage: { input_tokens: 0, output_tokens: 0, total_tokens: 0, llm_calls: 0 },
      run_id: "run-id",
      retrieval_trace: {},
      closest_clauses: [],
      run_timeline: [],
      disclaimer: "Decision support only.",
    };
    const chunks = [
      'event: answer_delta\ndata: {"text":"Thirty "}\n\n',
      'event: grounding_result\ndata: {"grounded":true}\n\n',
      `event: qa_result\ndata: ${JSON.stringify(finalResponse)}\n\n`,
    ];
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder();
        chunks.forEach((chunk) => controller.enqueue(encoder.encode(chunk)));
        controller.close();
      },
    });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(body)));
    const received: string[] = [];

    const result = await askQuestionStream("a".repeat(32), "What is the notice period?", (event) => {
      received.push(event.type);
    });

    expect(received).toEqual(["answer_delta", "grounding_result"]);
    expect(result.answer).toBe("Thirty days.");
    expect(result.grounded).toBe(true);
  });
});
