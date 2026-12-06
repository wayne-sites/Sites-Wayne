# NEXUS Design Contract

Este arquivo define a identidade visual e editorial do Nexus Brasil. A prioridade é clareza, personalidade e utilidade — não parecer uma demonstração de tecnologia.

## Direção

- O Nexus deve parecer um produto digital construído com intenção, não um template genérico de IA.
- A identidade é editorial e operacional: conteúdo claro, navegação previsível, hierarquia forte e detalhes gráficos discretos.
- A tecnologia deve aparecer no que o produto faz, não em efeitos decorativos.
- Evidência vem antes de espetáculo. Não publicar usuários, vendas, avaliações, cursos ou integrações fictícias.
- Uma página deve possuir uma ação principal clara. Ações secundárias não podem competir com ela.
- Gradientes, brilho, transparência e animações não são a identidade visual; evitar por padrão.
- Reutilizar componentes existentes antes de criar uma nova linguagem visual.

## Sistema visual

- Fundo principal claro e quente: `#f1f0eb`; superfícies: `#fbfaf7` e `#ffffff`.
- Texto principal: `#20221f`; texto secundário: `#777a73`; bordas: `#deded6`.
- Terracota `#b84d31` é o acento principal. Verde aparece apenas em estados positivos reais; amarelo em atenção; vermelho em erro ou risco.
- Tipografia padrão: Geist/Inter/system. Não adicionar fonte sem ganho legível e licença verificada.
- Bordas discretas e estruturais; arredondamento contido entre 3 e 8 px. Reservar formas circulares para indicadores e avatares.
- Não usar esferas luminosas, painéis flutuantes decorativos, gráficos cenográficos, contadores fictícios ou pilhas de avatares ilustrativos.

## Composição

- Começar por objetivo, prova/estado e ação; depois detalhes.
- Limitar cada seção a uma ideia dominante.
- Preservar ritmo vertical e alinhamento em grade. Evitar cartões repetidos sem hierarquia.
- Interfaces de trabalho usam painéis planos; efeitos decorativos devem ser raros e funcionais.
- Mobile não é redução mecânica: CTA, progresso e conteúdo essencial aparecem antes de detalhes.

## Copy

- Escrever em português brasileiro, com verbos concretos e consequências claras.
- Evitar slogans vazios, superlativos sem evidência e excesso de jargão em inglês.
- Não colocar “IA” no centro da comunicação quando o valor entregue é organização, criação ou execução.
- Diferenciar explicitamente: publicado, beta, em preparação, indisponível e planejado.
- Preço, prazo, prova e estatística precisam ter origem verificável.

## Interação e acesso

- Elementos interativos precisam de nome acessível, foco visível e estado discernível sem depender apenas de cor.
- Texto comum deve permanecer legível em celular; não reduzir informação importante para aparência de dashboard.
- Respeitar preferência de movimento reduzido em novas animações.
- Nenhum formulário coleta dado que não seja necessário para a ação informada.

## Gate de entrega

Antes de publicar uma mudança visual:

1. confirmar o objetivo comercial ou operacional;
2. testar teclado, mobile e contraste;
3. remover conteúdo fictício ou marcar o estado real;
4. executar lint, TypeScript, testes e build;
5. revisar o diff, segredos e dependências;
6. validar a prévia antes do merge.
