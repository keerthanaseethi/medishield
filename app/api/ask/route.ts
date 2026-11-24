import { contextToText, localAnswer, systemPrompt } from "../../../lib/medishield/assistant";
import type { AssistantContext, ChatSource } from "../../../lib/medishield/types";

interface AskPayload {
  context?: AssistantContext;
  apiKey?: string;
  model?: string;
  history?: Array<{ role: "user" | "assistant"; content: string }>;
}

function fallback(context: AssistantContext | undefined, notice?: string) {
  const safeContext: AssistantContext = context ?? {
    question: "",
    role: "analyst",
    topRisks: [],
    blastRadius: {
      entry: "none",
      reachable: [],
      edges: [],
      departments: [],
      careServices: [],
      blockedBySegmentation: 0,
    },
    controls: {
      patch: false,
      segmentation: false,
      mfa: false,
      backup: false,
      monitoring: false,
      removeAdmin: false,
    },
    activeDrill: null,
  };
  const result = localAnswer(safeContext);
  return Response.json({
    answer: result.answer,
    sources: result.sources,
    mode: "local",
    ...(notice ? { notice } : {}),
  });
}

export async function GET() {
  const configured = Boolean(
    process.env.OPENAI_API_KEY || process.env.MEDISHIELD_OPENAI_KEY,
  );
  return Response.json({
    configured,
    model: process.env.MEDISHIELD_MODEL || "gpt-4o-mini",
  });
}

export async function POST(request: Request) {
  let payload: AskPayload;
  try {
    payload = (await request.json()) as AskPayload;
  } catch {
    return fallback(undefined, "Invalid request body. Using local reasoning.");
  }

  const context = payload.context;
  if (!context?.question?.trim()) {
    return fallback(context, "No question supplied. Using local reasoning.");
  }

  const apiKey =
    payload.apiKey?.trim() ||
    process.env.OPENAI_API_KEY ||
    process.env.MEDISHIELD_OPENAI_KEY ||
    "";

  if (!apiKey) {
    return fallback(context, "No LLM key configured. Using local reasoning.");
  }

  const model = payload.model?.trim() || process.env.MEDISHIELD_MODEL || "gpt-4o-mini";
  const history = (payload.history ?? []).slice(-6).map((message) => ({
    role: message.role,
    content: message.content.slice(0, 1200),
  }));

  try {
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        temperature: 0.3,
        max_tokens: 500,
        messages: [
          { role: "system", content: systemPrompt(context) },
          ...history,
          {
            role: "user",
            content: `Question: ${context.question}\n\nVerified context:\n${contextToText(context)}`,
          },
        ],
      }),
      signal: AbortSignal.timeout(25000),
    });

    if (!response.ok) {
      const detail = await response.text();
      return fallback(
        context,
        `LLM request failed (${response.status}). Using local reasoning. ${detail.slice(0, 180)}`,
      );
    }

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const answer = data.choices?.[0]?.message?.content?.trim();
    if (!answer) return fallback(context, "LLM returned no answer. Using local reasoning.");

    const sources: ChatSource[] = context.topRisks.slice(0, 3).map((item) => ({
      label: item.name,
      detail: `${item.finding} · ${item.department} · score ${item.score}/100`,
    }));

    return Response.json({ answer, sources, mode: "llm", model });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return fallback(context, `LLM unavailable (${message}). Using local reasoning.`);
  }
}
