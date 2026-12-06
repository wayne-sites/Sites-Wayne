"use client";

import Link from "next/link";
import { FormEvent, useMemo, useState } from "react";
import { NexusWorkerEnrollment } from "./nexus-worker-enrollment";
import { NexusWorkerJobRunner } from "./nexus-worker-job-runner";
import { NexusNativeWorkbench } from "./nexus-native-workbench";
import styles from "./nexus-studio-home.module.css";

type ProjectType =
  | "website" | "app" | "software" | "ai" | "agent" | "automation" | "image" | "video"
  | "audio" | "presentation" | "document" | "spreadsheet" | "game" | "database" | "api" | "business";

type NexusProject = {
  id: string;
  name: string;
  description: string | null;
  project_type: ProjectType | "other";
  status: "draft" | "active" | "archived";
  artifacts?: Array<{ id: string; kind: string; name: string; path: string; version: number }>;
};

type CreateResponse = { project?: NexusProject; error?: string };

const creationCards: Array<{ type: ProjectType; label: string; code: string; description: string; href?: string }> = [
  { type: "website", label: "Site", code: "01", description: "Sites institucionais, lojas, portais e páginas de venda.", href: "/builder" },
  { type: "app", label: "Aplicativo", code: "02", description: "Aplicações web, mobile e experiências instaláveis." },
  { type: "software", label: "Software", code: "03", description: "Sistemas, painéis internos e ferramentas." },
  { type: "ai", label: "IA e modelos", code: "04", description: "Recursos inteligentes, classificação e geração.", href: "/ia" },
  { type: "agent", label: "Agente", code: "05", description: "Fluxos com ferramentas, memória e etapas de aprovação." },
  { type: "automation", label: "Automação", code: "06", description: "Rotinas, condições, integrações e resultados.", href: "/automacoes" },
  { type: "image", label: "Imagem", code: "07", description: "Identidade visual, ilustrações e materiais gráficos." },
  { type: "video", label: "Vídeo", code: "08", description: "Roteiros, narração, edição e materiais de apoio." },
  { type: "audio", label: "Áudio", code: "09", description: "Narração, voz, podcast e desenho de som." },
  { type: "presentation", label: "Apresentação", code: "10", description: "Apresentações comerciais e materiais executivos." },
  { type: "document", label: "Documento", code: "11", description: "Relatórios, propostas e documentação." },
  { type: "spreadsheet", label: "Planilha", code: "12", description: "Modelos, cálculos e organização de dados." },
  { type: "game", label: "Jogo", code: "13", description: "Jogos, protótipos e experiências interativas.", href: "/studio/wayne/CodeGenerator" },
  { type: "database", label: "Banco de dados", code: "14", description: "Estrutura, relações e controle de acesso." },
  { type: "api", label: "API", code: "15", description: "Serviços, webhooks e integrações." },
  { type: "business", label: "Negócio", code: "16", description: "Produto, vendas, processos e operação.", href: "/solucoes-corporativas" },
];

const creationModes = ["SIMPLE", "PRO", "DEVELOPER", "DESIGNER", "AUTOMATION", "BUSINESS", "AGENT"] as const;
const modeLabels: Record<(typeof creationModes)[number], string> = {
  SIMPLE: "Essencial",
  PRO: "Avançado",
  DEVELOPER: "Desenvolvimento",
  DESIGNER: "Design",
  AUTOMATION: "Automação",
  BUSINESS: "Negócios",
  AGENT: "Agente",
};
const projectTypeLabels: Record<string, string> = Object.fromEntries(creationCards.map((card) => [card.type, card.label]));
const projectStatusLabels = { draft: "Rascunho", active: "Ativo", archived: "Arquivado" } as const;

function projectNameFromBrief(brief: string) {
  const first = brief.trim().split(/[.!?\n]/)[0]?.trim() || "Projeto Nexus";
  return first.slice(0, 100);
}

export function NexusStudioHome({
  initialProjects,
  coreReady,
  pairingEnabled,
  wayneOwner = false,
}: {
  initialProjects: NexusProject[];
  coreReady: boolean;
  pairingEnabled: boolean;
  wayneOwner?: boolean;
}) {
  const [brief, setBrief] = useState("");
  const [selectedType, setSelectedType] = useState<ProjectType | null>(null);
  const [mode, setMode] = useState<(typeof creationModes)[number]>("SIMPLE");
  const [projects, setProjects] = useState(initialProjects);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState<NexusProject | null>(null);

  const selectedCard = useMemo(() => creationCards.find((card) => card.type === selectedType) || null, [selectedType]);

  async function createProject(event: FormEvent) {
    event.preventDefault();
    if (brief.trim().length < 10 || loading) return;
    setLoading(true);
    setError("");
    setCreated(null);
    try {
      const response = await fetch("/api/nexus/projects", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: projectNameFromBrief(brief),
          description: brief,
          ...(selectedType ? { project_type: selectedType } : {}),
          metadata: { source: "nexus-studio", creation_mode: mode },
        }),
      });
      const data = await response.json() as CreateResponse;
      if (!response.ok || !data.project) {
        setError(data.error || "Não foi possível criar o projeto.");
        return;
      }
      setCreated(data.project);
      setProjects((current) => [data.project!, ...current.filter((item) => item.id !== data.project!.id)]);
    } catch {
      setError("Não foi possível conectar ao Nexus Core.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className={styles.studio}>
      <section className={styles.createPanel}>
        {wayneOwner && <p className={styles.ownerLink}><Link href="/studio/wayne/SiteLab">Área privada WAYNE <span>→</span></Link></p>}
        <div className={styles.panelHeader}>
          <div>
            <span className={styles.kicker}>ESPAÇO DE TRABALHO / NOVO PROJETO</span>
            <h2>O que vamos construir?</h2>
            <p>Escolha uma categoria ou descreva o resultado que precisa. O projeto fica salvo na sua conta para você continuar depois.</p>
          </div>
          <span className={coreReady ? styles.ready : styles.pending}>{coreReady ? "BASE DISPONÍVEL" : "BASE INDISPONÍVEL"}</span>
        </div>

        <div className={styles.cards}>
          {creationCards.map((card) => (
            <button
              type="button"
              key={card.type}
              className={selectedType === card.type ? styles.selectedCard : styles.card}
              onClick={() => setSelectedType((current) => current === card.type ? null : card.type)}
              aria-pressed={selectedType === card.type}
            >
              <span>{card.code}</span>
              <strong>{card.label}</strong>
              <small>{card.description}</small>
            </button>
          ))}
        </div>

        <form className={styles.commandBox} onSubmit={createProject}>
          <label className={styles.briefLabel} htmlFor="nexus-project-brief">DESCREVA O PROJETO</label>
          <textarea
            id="nexus-project-brief"
            value={brief}
            onChange={(event) => setBrief(event.target.value)}
            maxLength={5000}
            placeholder="Descreva o que deseja construir, para quem será feito e qual problema precisa resolver..."
          />
          <div className={styles.modeRow} aria-label="Modo de criação">
            <span>ABORDAGEM</span>
            {creationModes.map((item) => (
              <button type="button" key={item} className={mode === item ? styles.activeMode : ""} onClick={() => setMode(item)} aria-pressed={mode === item}>
                {modeLabels[item]}
              </button>
            ))}
          </div>
          <div className={styles.commandFooter}>
            <span>{selectedCard ? `Categoria: ${selectedCard.label}` : "Categoria definida automaticamente"}</span>
            <button type="submit" disabled={brief.trim().length < 10 || loading}>{loading ? "CRIANDO..." : "CRIAR PROJETO"}</button>
          </div>
        </form>

        {error && <div className={styles.error} role="alert">{error}</div>}
        {created && (
          <div className={styles.created} role="status">
            <div><span>PROJETO CRIADO</span><strong>{created.name}</strong><small>{projectTypeLabels[created.project_type] || "Outro"} · {projectStatusLabels[created.status]} · {created.id.slice(0, 8).toUpperCase()}</small></div>
            {selectedCard?.href && (wayneOwner || selectedCard.type !== "game") && <Link href={`${selectedCard.href}?project=${encodeURIComponent(created.id)}`}>Abrir ferramenta <span>→</span></Link>}
          </div>
        )}
      </section>

      <section className={styles.projectSection}>
        <div className={styles.sectionHeader}><div><span className={styles.kicker}>HISTÓRICO DA CONTA</span><h2>Seus projetos</h2></div><strong>{projects.length}</strong></div>
        {projects.length ? (
          <div className={styles.projectGrid}>
            {projects.slice(0, 12).map((project) => (
              <article key={project.id}>
                <span>{projectTypeLabels[project.project_type] || "Outro"}</span>
                <h3>{project.name}</h3>
                {wayneOwner && project.project_type === "game" && <Link href="/studio/wayne">Abrir WAYNE Manager →</Link>}
                <p>{project.description || "Este projeto ainda não possui descrição."}</p>
                <footer><small>{project.artifacts?.length || 0} arquivos</small><code>{project.id.slice(0, 8)}</code></footer>
              </article>
            ))}
          </div>
        ) : (
          <div className={styles.empty}><strong>Nenhum projeto salvo ainda.</strong><p>Crie o primeiro projeto acima. Ele ficará disponível no histórico da sua conta.</p></div>
        )}
      </section>

      <NexusNativeWorkbench projects={projects.map(({ id, name }) => ({ id, name }))} />
      <NexusWorkerJobRunner projects={projects.map(({ id, name }) => ({ id, name }))} />
      <NexusWorkerEnrollment pairingEnabled={pairingEnabled} />
    </div>
  );
}
