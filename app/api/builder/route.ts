import { NextRequest, NextResponse } from "next/server";
import { getAIProviderConfig, type AIProviderConfig } from "@/lib/ai/config";
import {
  buildBuilderCapabilityPrompt,
  normalizeBuilderCapabilities,
} from "@/lib/builder/capabilities";
import { extractBuilderHtml, extractBuilderJson, validateBuilderProject } from "@/lib/builder/manifest";
import { clientIp, fetchWithTimeout, isSameOrigin, readJsonBody, requestId } from "@/lib/server/http";
import { log } from "@/lib/server/logger";
import { rateLimit } from "@/lib/server/rate-limit";
import { captureBuilderReview } from "@/lib/server/site-lab-store";

const PROJECT_TYPES = new Map([
  ["landing", "landing page comercial"],
  ["business", "site institucional"],
  ["portfolio", "portfólio"],
  ["dashboard", "painel/dashboard local"],
  ["catalog", "catálogo de produtos ou serviços"],
  ["education", "experiência educacional"],
  ["event", "site de evento"],
  ["community", "interface de comunidade"],
]);

const VISUAL_STYLES = new Map([
  ["premium", "premium e refinado"],
  ["futuristic", "futurista e tecnológico"],
  ["minimal", "minimalista e limpo"],
  ["corporate", "corporativo e confiável"],
  ["editorial", "editorial e tipográfico"],
  ["playful", "vibrante e amigável"],
  ["luxury", "luxuoso e sofisticado"],
  ["brutalist", "brutalista controlado e legível"],
]);

const BUILDER_RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    name: { type: "string" },
    kind: { type: "string", enum: ["static-web"] },
    summary: { type: "string" },
    stack: { type: "array", maxItems: 8, items: { type: "string" } },
    features: { type: "array", maxItems: 10, items: { type: "string" } },
    howToRun: { type: "string" },
    files: {
      type: "array",
      minItems: 1,
      maxItems: 10,
      items: {
        type: "object",
        properties: {
          path: { type: "string" },
          content: { type: "string" },
        },
        required: ["path", "content"],
        additionalProperties: false,
      },
    },
  },
  required: ["name", "kind", "summary", "stack", "features", "howToRun", "files"],
  additionalProperties: false,
} as const;

const builderSystemPrompt = [
  "Você é o Nexus Builder V2, um gerador de projetos web estáticos completos.",
  "Responda SOMENTE com um objeto JSON válido, sem markdown, comentários ou texto antes/depois.",
  "O projeto deve funcionar abrindo index.html diretamente no navegador, sem build, npm, backend ou servidor.",
  "Gere no máximo 10 arquivos usando apenas HTML, CSS, JavaScript, JSON, Markdown ou TXT.",
  "Use no máximo 8 itens em stack e no máximo 10 itens em features.",
  "Use caminhos relativos simples. Sempre inclua index.html e README.md.",
  "Priorize interface responsiva, acessibilidade, boa UX e código legível.",
  "Não inclua chaves, tokens, credenciais, .env, dados privados, trackers, mineração, pagamentos, downloads executáveis, shell, PowerShell, batch ou ações de deploy.",
  "Não invente integrações reais. Quando uma função exigiria backend/API, implemente apenas uma experiência local segura e documente a limitação no README.",
  "Schema obrigatório: {\"name\":string,\"kind\":\"static-web\",\"summary\":string,\"stack\":string[],\"features\":string[],\"howToRun\":string,\"files\":[{\"path\":string,\"content\":string}]}",
].join(" ");

const singleFileFallbackPrompt = [
  "Você é o Nexus Builder V2 em modo de recuperação.",
  "Responda SOMENTE com um documento HTML completo, começando por <!doctype html> e terminando em </html>.",
  "Não use markdown nem cercas de código.",
  "Inclua todo o CSS em <style> e todo JavaScript necessário em <script> no próprio arquivo.",
  "O resultado deve funcionar abrindo index.html diretamente no navegador, sem build, npm, backend ou servidor.",
  "Não use fetch, APIs externas, scripts externos, fontes externas, iframes, trackers, pagamentos ou formulários que enviem dados para servidores.",
  "Não inclua chaves, tokens, credenciais, dados privados, eval, mineração, downloads executáveis, shell, PowerShell, batch ou ações de deploy.",
  "Mantenha o documento abaixo de 18.000 caracteres e priorize interface responsiva, acessibilidade, boa UX e conteúdo completo.",
].join(" ");

function normalizeOption(value: unknown, options: Map<string, string>, fallback: string) {
  if (typeof value !== "string") return fallback;
  return options.has(value) ? value : fallback;
}

function generationContext(
  projectType: string,
  visualStyle: string,
  capabilityIds: string[],
) {
  const capabilityPrompt = buildBuilderCapabilityPrompt(capabilityIds);
  return [
    `Tipo de projeto: ${PROJECT_TYPES.get(projectType)}.`,
    `Direção visual: ${VISUAL_STYLES.get(visualStyle)}.`,
    capabilityPrompt ? `Módulos de qualidade ativos (${capabilityIds.length}):\n${capabilityPrompt}` : "Nenhum módulo opcional foi selecionado.",
  ].join("\n\n");
}

function recoveryContext(projectType: string, visualStyle: string, capabilityCount: number) {
  return [
    `Tipo de projeto: ${PROJECT_TYPES.get(projectType)}.`,
    `Direção visual: ${VISUAL_STYLES.get(visualStyle)}.`,
    `Foram solicitados ${capabilityCount} módulos de qualidade. Priorize responsividade, acessibilidade, SEO básico, performance, segurança, clareza de conteúdo e conversão sem inventar dados reais.`,
  ].join("\n");
}

function supportsStrictGroqOutput(provider: AIProviderConfig) {
  return provider.name === "groq" && (
    provider.model === "openai/gpt-oss-20b" ||
    provider.model === "openai/gpt-oss-120b"
  );
}

function providerStatus(error: unknown) {
  if (!error || typeof error !== "object" || !("status" in error)) return 0;
  return Number((error as { status?: number }).status) || 0;
}

function isRecoverableGenerationError(error: unknown) {
  const status = providerStatus(error);
  if (status === 400 || status === 408 || status === 429 || status >= 500) return true;
  if (!(error instanceof Error)) return false;
  return error.message === "provider_empty" || error.message.startsWith("builder_") || /timeout/i.test(error.message);
}

async function providerCompletion(
  provider: AIProviderConfig,
  messages: Array<{ role: "system" | "user"; content: string }>,
  temperature: number,
  options: { maxTokens?: number; structured?: boolean } = {},
) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (provider.apiKey) headers.authorization = `Bearer ${provider.apiKey}`;

  const payload: Record<string, unknown> = {
    model: provider.model,
    temperature,
    max_tokens: options.maxTokens ?? 3200,
    messages,
  };

  if (supportsStrictGroqOutput(provider)) {
    payload.reasoning_effort = "low";
    if (options.structured) {
      payload.response_format = {
        type: "json_schema",
        json_schema: {
          name: "nexus_builder_project",
          strict: true,
          schema: BUILDER_RESPONSE_SCHEMA,
        },
      };
    }
  }

  const response = await fetchWithTimeout(
    provider.apiUrl,
    {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    },
    35_000,
  );

  if (!response.ok) {
    const error = new Error(`provider_${response.status}`) as Error & { status?: number };
    error.status = response.status;
    throw error;
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    output_text?: string;
    result?: string;
  };
  const result = data.choices?.[0]?.message?.content || data.output_text || data.result;
  if (!result) throw new Error("provider_empty");
  return result;
}

function parseProject(raw: string) {
  return validateBuilderProject(extractBuilderJson(raw));
}

function buildSingleFileProject(rawHtml: string) {
  const html = extractBuilderHtml(rawHtml);
  const title = html.match(/<title[^>]*>([^<]{1,80})<\/title>/i)?.[1]?.trim() || "Projeto Nexus Builder";
  return validateBuilderProject({
    name: title,
    kind: "static-web",
    summary: "Projeto web estático gerado pelo Nexus Builder em modo de recuperação robusta.",
    stack: ["HTML", "CSS", "JavaScript"],
    features: ["Layout responsivo", "Conteúdo pronto para editar", "Execução local sem build"],
    howToRun: "Baixe os arquivos e abra index.html em um navegador moderno.",
    files: [
      { path: "index.html", content: html },
      {
        path: "README.md",
        content: [
          `# ${title}`,
          "",
          "Projeto web estático gerado pelo Nexus Builder.",
          "",
          "## Como executar",
          "Abra `index.html` em um navegador moderno. Nenhum build ou servidor é necessário.",
        ].join("\n"),
      },
    ],
  });
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function buildLocalFallbackProject(brief: string, projectType: string, visualStyle: string) {
  const safeBrief = escapeHtml(brief.slice(0, 1800));
  const typeLabel = PROJECT_TYPES.get(projectType) || "site web";
  const styleLabel = VISUAL_STYLES.get(visualStyle) || "moderno";
  const title = "Projeto Nexus";
  const html = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="Projeto web gerado pelo Nexus Builder em modo de recuperação local.">
  <title>${title}</title>
  <style>
    :root{font-family:Inter,system-ui,sans-serif;color-scheme:dark;background:#0a0d12;color:#eef2f7}*{box-sizing:border-box}body{margin:0;background:linear-gradient(160deg,#0a0d12,#111827);min-height:100vh}main{width:min(980px,92vw);margin:auto;padding:64px 0}section{background:#111827;border:1px solid #263244;border-radius:22px;padding:28px;margin:18px 0}h1{font-size:clamp(2.2rem,7vw,4.8rem);line-height:.95;margin:0 0 20px}h2{margin-top:0}p{color:#c5d0df;line-height:1.7}.tag{display:inline-block;border:1px solid #3d506b;border-radius:999px;padding:8px 12px;margin-bottom:20px}.cta{display:inline-block;margin-top:12px;padding:13px 18px;border-radius:12px;background:#eef2f7;color:#0a0d12;text-decoration:none;font-weight:700}@media(max-width:640px){main{padding:36px 0}section{padding:22px}}
  </style>
</head>
<body>
  <main>
    <span class="tag">Nexus Builder • recuperação automática</span>
    <h1>${title}</h1>
    <p>Base funcional criada automaticamente quando o provedor de IA não concluiu a saída estruturada.</p>
    <section><h2>Objetivo informado</h2><p>${safeBrief}</p></section>
    <section><h2>Direção do projeto</h2><p>Formato: ${escapeHtml(typeLabel)}. Estilo: ${escapeHtml(styleLabel)}. Esta versão preserva uma base responsiva, sem integrações externas e sem inventar dados comerciais.</p><a class="cta" href="#proximos">Continuar edição</a></section>
    <section id="proximos"><h2>Próximos ajustes</h2><p>Substitua placeholders por dados reais, refine conteúdo e gere novamente quando o provider estiver disponível para obter a versão completa assistida por IA.</p></section>
  </main>
</body>
</html>`;

  return validateBuilderProject({
    name: title,
    kind: "static-web",
    summary: "Pacote estático seguro criado pelo fallback local do Nexus Builder.",
    stack: ["HTML", "CSS"],
    features: ["Responsivo", "Sem dependências externas", "Fallback local seguro"],
    howToRun: "Abra index.html diretamente em um navegador moderno.",
    files: [
      { path: "index.html", content: html },
      {
        path: "README.md",
        content: [
          `# ${title}`,
          "",
          "Gerado pelo fallback local do Nexus Builder porque o provider não concluiu a geração principal.",
          "",
          "## Pedido original",
          brief.slice(0, 1800),
          "",
          "## Como executar",
          "Abra `index.html` diretamente no navegador.",
        ].join("\n"),
      },
    ],
  });
}

async function htmlRecovery(
  provider: AIProviderConfig,
  brief: string,
  projectType: string,
  visualStyle: string,
  capabilityCount: number,
) {
  const fallback = await providerCompletion(
    provider,
    [
      { role: "system", content: singleFileFallbackPrompt },
      {
        role: "user",
        content: `Crie o site completo para este pedido:\n\n${brief}\n\n${recoveryContext(projectType, visualStyle, capabilityCount)}`,
      },
    ],
    0.15,
    { maxTokens: 2600 },
  );
  return buildSingleFileProject(fallback);
}

export async function POST(request: NextRequest) {
  const id = requestId(request);
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: "Origem não autorizada.", requestId: id }, { status: 403 });
  }
  const configuredLimit = Number(process.env.BUILDER_FREE_DAILY_LIMIT || 4);
  const limit = Number.isFinite(configuredLimit) && configuredLimit > 0 ? Math.floor(configuredLimit) : 4;
  const usage = rateLimit(`builder:${clientIp(request)}`, limit, 86_400_000);
  if (!usage.allowed) {
    return NextResponse.json(
      { error: "Limite diário do Builder atingido.", code: "builder_rate_limited", requestId: id },
      { status: 429, headers: { "retry-after": String(usage.retryAfterSeconds) } },
    );
  }

  const parsedBody = await readJsonBody<unknown>(request, 35_000);
  if (!parsedBody.ok) return NextResponse.json({ error: parsedBody.reason === "too_large" ? "Solicitação muito grande." : "JSON inválido.", requestId: id }, { status: parsedBody.reason === "too_large" ? 413 : 400 });
  if (!parsedBody.value || typeof parsedBody.value !== "object" || Array.isArray(parsedBody.value)) return NextResponse.json({ error: "JSON inválido.", requestId: id }, { status: 400 });
  const body = parsedBody.value as {
    brief?: unknown;
    capabilities?: unknown;
    projectType?: unknown;
    visualStyle?: unknown;
    ownerReview?: unknown;
  };

  const brief = typeof body.brief === "string" ? body.brief.trim() : "";
  if (brief.length < 20 || brief.length > 4000) {
    return NextResponse.json(
      { error: "Descreva o projeto usando entre 20 e 4.000 caracteres.", requestId: id },
      { status: 400 },
    );
  }

  const capabilityIds = normalizeBuilderCapabilities(body.capabilities);
  const projectType = normalizeOption(body.projectType, PROJECT_TYPES, "landing");
  const visualStyle = normalizeOption(body.visualStyle, VISUAL_STYLES, "premium");
  const context = generationContext(projectType, visualStyle, capabilityIds);

  let provider: AIProviderConfig | null;
  try {
    provider = getAIProviderConfig();
  } catch (error) {
    log("error", "nexus-builder", "invalid_provider_config", { requestId: id, error });
    return NextResponse.json(
      { error: "O provedor de IA está configurado incorretamente.", code: "invalid_provider_config", requestId: id },
      { status: 503 },
    );
  }

  if (!provider) {
    return NextResponse.json(
      { error: "O Nexus Builder precisa de um provedor de IA ativo.", code: "ai_not_configured", requestId: id },
      { status: 503 },
    );
  }

  try {
    let project;
    let generationPath: "structured" | "repaired" | "html-fallback" | "local-fallback" = "structured";
    let first: string | null = null;

    try {
      first = await providerCompletion(
        provider,
        [
          { role: "system", content: builderSystemPrompt },
          {
            role: "user",
            content: `Crie um projeto completo para este pedido:\n\n${brief}\n\n${context}\n\nEntregue somente o JSON no schema exigido.`,
          },
        ],
        0.2,
        { structured: true, maxTokens: capabilityIds.length > 60 ? 3000 : 3400 },
      );
    } catch (structuredError) {
      if (!isRecoverableGenerationError(structuredError)) throw structuredError;
      log("warn", "nexus-builder", "structured_generation_failed_using_recovery", {
        requestId: id,
        provider: provider.name,
        status: providerStatus(structuredError) || undefined,
        error: structuredError,
      });
      try {
        project = await htmlRecovery(provider, brief, projectType, visualStyle, capabilityIds.length);
        generationPath = "html-fallback";
      } catch (fallbackError) {
        if (!isRecoverableGenerationError(fallbackError)) throw fallbackError;
        log("warn", "nexus-builder", "provider_recovery_failed_using_local_fallback", {
          requestId: id,
          provider: provider.name,
          status: providerStatus(fallbackError) || undefined,
          error: fallbackError,
        });
        project = buildLocalFallbackProject(brief, projectType, visualStyle);
        generationPath = "local-fallback";
      }
    }

    if (first) {
      try {
        project = parseProject(first);
      } catch (firstError) {
        log("warn", "nexus-builder", "first_manifest_invalid", {
          requestId: id,
          provider: provider.name,
          error: firstError,
        });

        try {
          const repaired = await providerCompletion(
            provider,
            [
              {
                role: "system",
                content: `${builderSystemPrompt} Corrija a saída fornecida para cumprir exatamente o schema e as restrições.`,
              },
              {
                role: "user",
                content: `Pedido original:\n${brief}\n\n${context}\n\nSaída inválida a corrigir:\n${first.slice(0, 30_000)}`,
              },
            ],
            0,
            { structured: true, maxTokens: 3000 },
          );
          project = parseProject(repaired);
          generationPath = "repaired";
        } catch (repairError) {
          if (!isRecoverableGenerationError(repairError)) throw repairError;
          log("warn", "nexus-builder", "manifest_repair_failed_using_html_fallback", {
            requestId: id,
            provider: provider.name,
            status: providerStatus(repairError) || undefined,
            error: repairError,
          });
          try {
            project = await htmlRecovery(provider, brief, projectType, visualStyle, capabilityIds.length);
            generationPath = "html-fallback";
          } catch (fallbackError) {
            if (!isRecoverableGenerationError(fallbackError)) throw fallbackError;
            log("warn", "nexus-builder", "html_fallback_failed_using_local_fallback", {
              requestId: id,
              provider: provider.name,
              status: providerStatus(fallbackError) || undefined,
              error: fallbackError,
            });
            project = buildLocalFallbackProject(brief, projectType, visualStyle);
            generationPath = "local-fallback";
          }
        }
      }
    }

    const ownerReview = await captureBuilderReview(project, body.ownerReview === true);
    return NextResponse.json({
      project,
      ownerReview,
      mode: "live",
      provider: provider.name,
      model: provider.model,
      remaining: usage.remaining,
      capabilities: capabilityIds,
      projectType,
      visualStyle,
      generationPath,
      requestId: id,
    });
  } catch (error) {
    const status = providerStatus(error);
    log("warn", "nexus-builder", "generation_failed", {
      requestId: id,
      provider: provider.name,
      status: status || undefined,
      error,
    });

    if (status === 401 || status === 403) {
      return NextResponse.json(
        { error: "A credencial do provedor de IA foi recusada.", code: "provider_auth_failed", requestId: id },
        { status: 503 },
      );
    }
    if (status === 429) {
      return NextResponse.json(
        { error: "O provedor de IA atingiu o limite temporário e a recuperação automática não pôde concluir.", code: "provider_rate_limited", requestId: id },
        { status: 503 },
      );
    }

    return NextResponse.json(
      {
        error: "O Builder encontrou uma falha interna antes de concluir a recuperação automática.",
        code: "builder_generation_failed",
        requestId: id,
      },
      { status: 502 },
    );
  }
}
