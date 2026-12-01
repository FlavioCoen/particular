# Orçamentos

Aplicativo web para uma loja que **instala** produtos (com veículo, prazo e mão
de obra) e também **vende direto no balcão**. Funciona como PWA-friendly,
salva os dados na nuvem (ou no navegador em modo local) e gera orçamento em
PDF/impressão + mensagem de WhatsApp.

> Escopo completo em [`docs/escopo.md`](docs/escopo.md).

## O que já está pronto

- Catálogo com três tipos de item: **unitário**, **por área (cm²)** e **serviço**.
- Calculadora de rolo para película (largura × comprimento, custo e perda).
- Preço por margem sobre a venda, com imposto: `custo ÷ (1 − margem − imposto)`.
- Orçamento com cliente, veículo opcional, itens, prazo, validade, desconto,
  deslocamento, sinal e parcelas.
- Película: digite largura × altura e o app calcula cm², m² e preço.
- Status: rascunho, enviado, aprovado, recusado, concluído e cancelado.
- Impressão A4 com logo e dados da empresa, além de link direto para WhatsApp.
- Histórico com busca por cliente, telefone, placa e número.
- Clientes e veículos salvos automaticamente para reutilizar.
- Backup completo em JSON (exportar/importar) compatível com os dois modos.
- Login com e-mail/senha, contas independentes e **aprovação manual** de
  acesso (via Supabase), com painel de administração e aviso da liberação por
  WhatsApp.
- Cada loja tem produtos, clientes, veículos, orçamentos e configurações
  isolados por conta (RLS).
- **Responsivo para celular e tablet**: barra inferior estilo app, listas em
  cartões, formulários e editor de orçamento otimizados para toque.
- Sem Supabase configurado, o app continua funcionando em **modo local**.

## Como rodar

Requisitos: Node.js 20+ e npm.

```bash
npm install
npm run dev
```

Abra o endereço mostrado no terminal (normalmente `http://localhost:5173`).

Para gerar a versão de produção:

```bash
npm run build
npm run preview
```

Os arquivos finais ficam em `dist/`.

## Login e nuvem (Supabase)

O login, o isolamento por conta e a aprovação de usuários usam o
[Supabase](https://supabase.com) (plano gratuito). O passo a passo completo
está em [`docs/supabase.md`](docs/supabase.md).

Resumo:

1. Crie o projeto e rode `supabase/schema.sql` no SQL Editor.
2. Copie `.env.example` para `.env.local` e preencha a URL e a chave `anon`.
3. Crie sua conta no app e torne-a administradora (comando no guia).
4. Aprove as demais contas em **Usuários**.

Sem essas variáveis, o app abre em **modo local**: os dados ficam no navegador
e não há login.

## Publicar

### GitHub Pages

O projeto já inclui o workflow `.github/workflows/deploy.yml`.

1. Crie um repositório no GitHub e envie o código para a branch `main`.
2. Em **Settings → Pages**, escolha **GitHub Actions** como fonte.
3. Em **Settings → Secrets and variables → Actions**, crie
   `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`.
4. Cada push na `main` publica a versão nova.

Sem os secrets, o site publicado sobe em modo local (sem login).

A aplicação usa `HashRouter`, então funciona em qualquer subpasta
(`usuario.github.io/repositorio/`) sem configuração extra.

### Hostinger

1. Rode `npm run build`.
2. Envie **o conteúdo** da pasta `dist/` para `public_html` (Gerenciador de
   Arquivos ou FTP).
3. Pronto. Como as rotas ficam no `#`, não precisa de regra de rewrite.

## Dados e backup

- **Com Supabase:** login, contas e dados operacionais ficam na nuvem. Cada
  conta enxerga só os próprios produtos, clientes, veículos, orçamentos e
  configurações (Row Level Security). O mesmo login pode ser usado em outro
  computador.
- **Modo local:** os dados ficam no **IndexedDB deste navegador** (nada vai
  para servidor). Celular e computador não sincronizam; use
  **Configurações → Exportar backup** e **Importar backup**.
- O backup funciona nos dois modos: exporte de um e importe no outro.
- Os dados operacionais são locais apenas quando o Supabase não está
  configurado.
- O backup inclui empresa, logo, catálogo, clientes, veículos e orçamentos.

## Estrutura

```
src/
  auth/           Sessão, perfil, status de aprovação e login
  components/     Layout, componentes de UI e formulário de produto
  data/           Camada de dados unificada (Dexie local + Supabase)
  db/             Tipos, conexão Dexie/IndexedDB e configurações padrão
  lib/            Cálculos, formatação, WhatsApp, numeração, backup e Supabase
  pages/          Painel, orçamentos, produto, clientes, configurações,
                  login, espera por aprovação e admin de usuários
supabase/schema.sql  Tabelas, RLS e gatilho de perfil pendente
docs/escopo.md       Regras de negócio e decisões do produto
docs/supabase.md     Passo a passo da nuvem, login e aprovação
```

## Regras de cálculo

**Margem sobre a venda** (padrão):

```
preço = custo ÷ (1 − margem% − imposto%)
```

**Película**:

```
custo/cm² = custo do rolo ÷ (largura_cm × comprimento_cm × (1 − perda%))
preço do item = largura × altura × preço/cm²
```

Exemplo: rolo 1,52 m × 30 m, custo R$ 900, perda 10%, margem 45%, imposto 8%
→ R$ 0,00467/cm². Um vidro de 100 × 60 cm sai por R$ 28,00.

## Próximos passos (roadmap)

- PWA instalável com cache offline.
- Atualização em tempo real entre abas/dispositivos.
- Ordem de serviço e etiquetas.
- Estoque de rolos.
- CAPTCHA no cadastro e SMTP próprio para e-mails.
- Financeiro e nota fiscal.
