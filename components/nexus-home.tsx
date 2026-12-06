"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { SearchDialog } from "@/components/search-dialog";
import { siteConfig } from "@/config/site";
import styles from "./nexus-home.module.css";

const navigation = [
  {
    label: "TRABALHO",
    items: [
      { label: "Visão geral", code: "01", href: "/", description: "Página inicial" },
      { label: "Nexus Studio", code: "02", href: "/studio", description: "Projetos e arquivos da sua conta" },
      { label: "Sites Wayne", code: "03", href: "/sites", description: "Criação de sites e projetos publicados" },
      { label: "Ferramentas", code: "04", href: "/tools", description: "Utilitários para o dia a dia" },
      { label: "Automações", code: "05", href: "/automacoes", description: "Tarefas e dispositivos" },
    ],
  },
  {
    label: "DESCOBRIR",
    items: [
      { label: "Explorar", code: "06", href: "/explorar", description: "Conteúdos e recursos do ecossistema" },
      { label: "Aprender", code: "07", href: "/aprender", description: "Trilhas e materiais de estudo" },
      { label: "Vídeos", code: "08", href: "/videos", description: "Biblioteca de vídeos" },
      { label: "Comunidades", code: "09", href: "/comunidades", description: "Espaços de troca" },
      { label: "Marketplace", code: "10", href: "/marketplace", description: "Produtos e serviços digitais" },
    ],
  },
];

const searchData = [
  { type: "Trabalho", title: "Nexus Studio", detail: "Projetos, arquivos e execuções da sua conta", href: "/studio" },
  { type: "Trabalho", title: "Sites Wayne", detail: "Projetos web e serviços digitais", href: "/sites" },
  { type: "Trabalho", title: "Ferramentas", detail: "Utilitários e recursos disponíveis", href: "/tools" },
  { type: "Trabalho", title: "Automações", detail: "Dispositivos e tarefas", href: "/automacoes" },
  { type: "Serviço", title: "Contratar um site", detail: "Conheça os serviços Sites Wayne", href: "/servicos" },
  { type: "Serviço", title: "Auditoria de site", detail: "Avalie seu site atual", href: "/auditoria" },
  { type: "Aprendizado", title: "Wayne Game Lab", detail: "Trilha de desenvolvimento de jogos", href: "/aprender/game-dev" },
  { type: "Aprendizado", title: "Área de aprendizagem", detail: "Cursos e materiais em preparação", href: "/aprender" },
  { type: "Recurso", title: "Nexus IA", detail: "Ferramentas em versão beta", href: "/ia" },
  { type: "Recurso", title: "Marketplace", detail: "Vitrine de produtos digitais", href: "/marketplace" },
  { type: "Projeto", title: "Barbearia Wayne", detail: "Projeto publicado", href: "/barbearia-wayne" },
];

function Logo() {
  return (
    <Link className={styles.brand} href="/" aria-label={`${siteConfig.name} — início`}>
      <span className={styles.brandMark} aria-hidden="true"><i /></span>
      <span className={styles.brandName}>NEXUS<small>BRASIL</small></span>
    </Link>
  );
}

export function NexusHome() {
  const [query, setQuery] = useState("");
  const [searchType, setSearchType] = useState("Todos");
  const [searchOpen, setSearchOpen] = useState(false);

  const results = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase("pt-BR");
    return searchData.filter((item) => {
      const matchesType = searchType === "Todos" || item.type === searchType;
      const matchesQuery = !normalized
        || `${item.type} ${item.title} ${item.detail}`.toLocaleLowerCase("pt-BR").includes(normalized);
      return matchesType && matchesQuery;
    });
  }, [query, searchType]);

  return (
    <div className={styles.app}>
      <aside className={styles.sidebar}>
        <Logo />
        <div className={styles.sidebarRule} />
        <nav aria-label="Navegação principal">
          {navigation.map((group) => (
            <div className={styles.navGroup} key={group.label}>
              <p>{group.label}</p>
              {group.items.map((item) => (
                <Link
                  className={item.href === "/" ? styles.activeNav : styles.navLink}
                  href={item.href}
                  key={item.href}
                  aria-current={item.href === "/" ? "page" : undefined}
                >
                  <span>{item.code}</span>{item.label}
                </Link>
              ))}
            </div>
          ))}
        </nav>
        <div className={styles.sidebarCta}>
          <span>PROJETO PRÓPRIO?</span>
          <strong>Coloque sua ideia no ar.</strong>
          <p>Sites rápidos, identidade consistente e estrutura pronta para crescer.</p>
          <Link href="/servicos">Conhecer serviços <span>↗</span></Link>
        </div>
        <div className={styles.sidebarFoot}>
          <span className={styles.statusDot} />
          <span>Portal em evolução</span>
          <Link href="/entrar">Acessar conta</Link>
        </div>
      </aside>

      <main className={styles.main}>
        <header className={styles.topbar}>
          <div className={styles.breadcrumb}><span>PLATAFORMA</span><i>/</i><strong>VISÃO GERAL</strong></div>
          <div className={styles.topActions}>
            <button className={styles.searchButton} onClick={() => setSearchOpen(true)} aria-label="Abrir busca">
              <span aria-hidden="true">⌕</span><span>Buscar no Nexus</span><kbd>Ctrl K</kbd>
            </button>
            <Link className={styles.signIn} href="/entrar">Entrar</Link>
            <Link className={styles.createAccount} href="/cadastro">Criar conta <span>↗</span></Link>
          </div>
        </header>

        <div className={styles.content}>
          <section className={styles.hero}>
            <div className={styles.heroCopy}>
              <p className={styles.eyebrow}><span /> UM AMBIENTE PARA QUEM CONSTRÓI</p>
              <h1>Ideias boas<br />merecem <em>execução.</em></h1>
              <p className={styles.heroDescription}>
                Reúna projetos, ferramentas e soluções digitais em um só lugar.
                Escolha o próximo passo e concentre sua energia no que precisa sair do papel.
              </p>
              <div className={styles.heroActions}>
                <Link className={styles.primaryAction} href="/studio">Abrir o Studio <span>↗</span></Link>
                <Link className={styles.secondaryAction} href="/servicos">Ver soluções Sites Wayne <span>→</span></Link>
              </div>
              <div className={styles.heroNote}>
                <span className={styles.noteIndex}>Nº 01</span>
                <p><strong>Feito para tirar projetos do papel.</strong><small>Sem métricas cenográficas. Sem atalhos fictícios.</small></p>
              </div>
            </div>

            <article className={styles.featureCard}>
              <div className={styles.featureTop}>
                <span>EM DESTAQUE</span>
                <span className={styles.published}><i /> PUBLICADO</span>
              </div>
              <div className={styles.projectVisual}>
                <span className={styles.projectMonogram}>BW</span>
                <span className={styles.projectVisualLabel}>SITES WAYNE <i> / </i> PROJETO 001</span>
                <div className={styles.projectLines}><i /><i /><i /></div>
              </div>
              <div className={styles.featureBody}>
                <div className={styles.featureMeta}><span>PROJETO REAL</span><span>EXPERIÊNCIA WEB</span></div>
                <h2>Barbearia Wayne</h2>
                <p>Identidade visual marcante, apresentação de serviços e uma experiência responsiva para o negócio.</p>
                <Link href="/barbearia-wayne">Ver projeto <span>↗</span></Link>
              </div>
            </article>
          </section>

          <section className={styles.startSection}>
            <div className={styles.sectionHeader}>
              <div><p className={styles.eyebrow}>PONTOS DE PARTIDA</p><h2>O que você precisa fazer?</h2></div>
              <span className={styles.sectionNumber}>01 — 04</span>
            </div>
            <div className={styles.actionGrid}>
              <Link href="/studio" className={styles.actionCard}>
                <span className={styles.cardIndex}>01 / CRIAR</span>
                <span className={styles.cardArrow}>↗</span>
                <h3>Nexus Studio</h3>
                <p>Organize projetos, acompanhe arquivos e continue seu trabalho de onde parou.</p>
                <span className={styles.cardLink}>Abrir espaço de trabalho <b>→</b></span>
              </Link>
              <Link href="/sites" className={styles.actionCard}>
                <span className={styles.cardIndex}>02 / PUBLICAR</span>
                <span className={styles.cardArrow}>↗</span>
                <h3>Sites Wayne</h3>
                <p>Conheça projetos publicados ou planeje uma presença digital para seu negócio.</p>
                <span className={styles.cardLink}>Explorar sites <b>→</b></span>
              </Link>
              <Link href="/tools" className={styles.actionCard}>
                <span className={styles.cardIndex}>03 / RESOLVER</span>
                <span className={styles.cardArrow}>↗</span>
                <h3>Ferramentas</h3>
                <p>Acesse utilitários para tarefas práticas de criação e operação.</p>
                <span className={styles.cardLink}>Ver ferramentas <b>→</b></span>
              </Link>
              <Link href="/servicos" className={styles.actionCard}>
                <span className={styles.cardIndex}>04 / CONTRATAR</span>
                <span className={styles.cardArrow}>↗</span>
                <h3>Serviços digitais</h3>
                <p>Solicite um site, uma solução sob medida ou uma análise do seu projeto atual.</p>
                <span className={styles.cardLink}>Conhecer serviços <b>→</b></span>
              </Link>
            </div>
          </section>

          <section className={styles.statusSection}>
            <div className={styles.statusHeading}>
              <div><p className={styles.eyebrow}>DISPONIBILIDADE</p><h2>O que já está no ar</h2></div>
              <p>Os estados abaixo refletem a situação atual de cada área.</p>
            </div>
            <div className={styles.statusList}>
              <Link href="/aprender/game-dev" className={styles.statusRow}>
                <span className={styles.statusCode}>A1</span><span className={styles.statusName}>Wayne Game Lab<small>Trilha de desenvolvimento de jogos</small></span>
                <span className={styles.statusBadge}><i /> PUBLICADO</span><span className={styles.statusArrow}>↗</span>
              </Link>
              <Link href="/ia" className={styles.statusRow}>
                <span className={styles.statusCode}>A2</span><span className={styles.statusName}>Nexus IA<small>Ferramentas assistivas em versão beta</small></span>
                <span className={styles.statusBeta}>BETA</span><span className={styles.statusArrow}>↗</span>
              </Link>
              <Link href="/marketplace" className={styles.statusRow}>
                <span className={styles.statusCode}>A3</span><span className={styles.statusName}>Marketplace<small>Vitrine de produtos e serviços digitais</small></span>
                <span className={styles.statusSoon}>EM PREPARAÇÃO</span><span className={styles.statusArrow}>↗</span>
              </Link>
              <Link href="/comunidades" className={styles.statusRow}>
                <span className={styles.statusCode}>A4</span><span className={styles.statusName}>Comunidades<small>Espaços temáticos e troca entre membros</small></span>
                <span className={styles.statusSoon}>EM PREPARAÇÃO</span><span className={styles.statusArrow}>↗</span>
              </Link>
            </div>
          </section>

          <footer className={styles.footer}>
            <div><Logo /><p>{siteConfig.description}</p></div>
            <nav aria-label="Links institucionais"><Link href="/termos">Termos</Link><Link href="/privacidade">Privacidade</Link><Link href="/servicos">Contato comercial</Link></nav>
            <small>© {new Date().getFullYear()} {siteConfig.name}. Todos os direitos reservados.</small>
          </footer>
        </div>
      </main>

      <nav className={styles.mobileNav} aria-label="Navegação móvel">
        <Link href="/">Início</Link><Link href="/studio">Studio</Link><Link href="/sites">Sites</Link><Link href="/tools">Tools</Link><Link href="/entrar">Conta</Link>
      </nav>

      <SearchDialog open={searchOpen} onOpenChange={setSearchOpen} className={styles.searchModal}>
        <div className={styles.searchInput}>
          <span>⌕</span>
          <input aria-label="Buscar no Nexus" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Busque projetos, ferramentas e recursos..." />
          <button type="button" onClick={() => setSearchOpen(false)} aria-label="Fechar busca">Esc</button>
        </div>
        <div className={styles.searchFilters}>
          {["Todos", "Trabalho", "Serviço", "Aprendizado", "Recurso", "Projeto"].map((type) => (
            <button type="button" aria-pressed={searchType === type} className={searchType === type ? styles.selectedFilter : ""} onClick={() => setSearchType(type)} key={type}>{type}</button>
          ))}
        </div>
        <div className={styles.searchResults}>
          <p>{query ? `RESULTADOS PARA “${query}”` : "ACESSOS RÁPIDOS"}</p>
          {results.length ? results.map((item) => (
            <Link href={item.href} key={item.title} onClick={() => setSearchOpen(false)}>
              <span>{item.type.slice(0, 1)}</span><span><strong>{item.title}</strong><small>{item.type} · {item.detail}</small></span><i>↗</i>
            </Link>
          )) : <div className={styles.emptySearch}><strong>Nenhum resultado.</strong><small>Tente outro termo de busca.</small></div>}
        </div>
      </SearchDialog>
    </div>
  );
}
