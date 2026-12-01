# Conectar o Supabase (login + nuvem)

Este guia deixa o app com **login**, **contas independentes** e **aprovação
manual** de acesso. Sem as variáveis de ambiente, o app continua em **modo
local** (dados no navegador).

## 1. Criar o projeto

1. Acesse <https://supabase.com> e crie uma conta gratuita.
2. Crie um projeto (escolha uma região próxima, ex.: São Paulo).
3. Guarde a senha do banco que ele pedir.

## 2. Criar o banco

1. No painel do projeto, abra **SQL Editor**.
2. Copie todo o conteúdo de [`supabase/schema.sql`](../supabase/schema.sql).
3. Cole e clique em **Run**.

Isso cria as tabelas `profiles`, `settings`, `products`, `clients`,
`vehicles`, `quotes` e `quote_items`, com as regras de isolamento (RLS) e o
gatilho que cria o perfil **pendente** no cadastro.

## 3. Configurar o login

Em **Authentication**:

- **Providers → Email**: deixe habilitado.
- **Email → Confirm email**: recomendado **desligado**. A aprovação manual do
  dono já é a barreira real de acesso, e desligar evita gastar a cota de
  e-mails do Supabase (veja [E-mail e limites](#9-e-mail-e-limites)).
- **URL Configuration**:
  - **Site URL**: o endereço onde o app roda.
    - Local: `http://localhost:5173`
    - GitHub Pages: `https://SEU-USUARIO.github.io/SEU-REPOSITORIO/`
  - **Redirect URLs**: adicione os mesmos endereços, incluindo a barra final.

> O app usa `HashRouter`, por isso os links de confirmação voltam para a raiz
> do site (sem `#`). O Supabase troca o código e o app assume a navegação.

## 4. Pegar as chaves

Em **Project Settings → API**, copie:

- **Project URL** → `VITE_SUPABASE_URL`
- **anon public key** → `VITE_SUPABASE_ANON_KEY`

Crie um arquivo `.env.local` na raiz (a partir de `.env.example`):

```env
VITE_SUPABASE_URL=https://xxxxxxxx.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGciOi...
```

Nunca use a chave `service_role` no frontend.

## 5. Criar sua conta de administrador

1. Rode `npm run dev` e abra o app.
2. Clique em **Criar conta** e cadastre-se (se a confirmação de e-mail estiver
   ligada, confirme antes de entrar).
3. No **SQL Editor** do Supabase, rode trocando o e-mail:

```sql
update public.profiles
   set role = 'owner', status = 'active'
 where email = 'seu@email.com';
```

4. Recarregue o app. O menu **Usuários** aparece no rodapé da barra lateral.

## 6. Aprovar outras pessoas

- Quem se cadastrar entra como **pendente** e vê só a tela de espera. O
  cadastro pede **nome, loja, e-mail, telefone (opcional) e senha**.
- Em **Usuários**, clique em **Aprovar** para liberar ou **Bloquear** para
  cortar o acesso na hora.
- **Reativar** devolve o acesso de uma conta bloqueada.
- Depois de aprovar, aparece o botão **Avisar** (WhatsApp) ao lado da pessoa.
  Ele abre a conversa com a mensagem de liberação já pronta — basta enviar.
  Só aparece se o cadastro tiver telefone.

> O e-mail serve **apenas como login**. Nenhum e-mail é enviado para avisar da
> aprovação; o aviso é feito pelo WhatsApp (manual e gratuito).

### Atualizar um banco já criado

Se o projeto já existia antes da coluna de telefone, rode no SQL Editor:

```sql
alter table public.profiles add column if not exists phone text;
```

Rodar o `supabase/schema.sql` inteiro de novo também é seguro (usa
`if not exists`).

## 7. Publicar no GitHub Pages

No repositório, em **Settings → Secrets and variables → Actions**, crie:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

O workflow `.github/workflows/deploy.yml` injeta esses valores no build. Os
mesmos secrets alimentam o **keep-alive** diário do banco (seção 10).

## 8. Extras recomendados

- **CAPTCHA**: em **Authentication → Settings**, ative o Cloudflare Turnstile
  (ou hCaptcha) para reduzir cadastros automatizados.
- **SMTP próprio**: só é necessário se você quiser enviar confirmação de
  cadastro ou redefinição de senha por e-mail. Configure Resend/Brevo (planos
  gratuitos) em **Authentication → SMTP Settings**.

## 9. E-mail e limites

O servidor de e-mail embutido do Supabase serve apenas para testes: envia
cerca de **2 e-mails por hora** por projeto, e confirmação de cadastro e
redefinição de senha **dividem a mesma cota**. Se estourar, o cadastro falha
com erro de *email rate limit exceeded*.

O app **não usa e-mail** para avisar da liberação — esse aviso é feito pelo
botão **Avisar** (WhatsApp). O e-mail entra só como **login** e, se você
quiser, na redefinição de senha.

Como o app já tem **aprovação manual** do dono, o caminho mais simples e
gratuito é:

1. **Desligar "Confirm email"** em Authentication → Providers → Email. O
   cadastro entra direto como **pendente**, sem enviar e-mail nenhum, e o
   usuário vê a tela de espera.
2. **Redefinição de senha**, escolha uma opção:
   - **SMTP próprio (recomendado)**: Resend (3.000 e-mails/mês grátis) ou
     Brevo (300/dia grátis) em Authentication → SMTP Settings.
   - **Sem SMTP**: o dono redefine a senha pelo painel do Supabase
     (Authentication → Users → menu do usuário → *Reset password*) e passa a
     senha nova para a pessoa. Isso não gasta cota de e-mail do app.

> Com a confirmação desligada, qualquer pessoa consegue **criar** uma conta,
> mas continua presa na tela de espera até o dono aprovar. Os dados seguem
> isolados por RLS.

## 10. Manter o banco acordado (keep-alive)

O plano gratuito **pausa o projeto após 7 dias sem atividade** e só volta
clicando no painel. O workflow
[`.github/workflows/keep-alive.yml`](../.github/workflows/keep-alive.yml) faz
uma consulta leve **todos os dias** para evitar a pausa. Ele usa os mesmos
secrets do deploy:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

Depois de configurar os secrets, abra **Actions → Keep-alive do Supabase →
Run workflow** uma vez para testar. Se o projeto estiver pausado, a execução
falha com um aviso — restaure no painel e rode de novo.

Detalhes:

- O GitHub pode atrasar o horário agendado em alguns minutos; o que importa é
  rodar pelo menos uma vez dentro de 7 dias.
- Em repositório **público**, o GitHub desativa agendamentos após 60 dias sem
  nenhum push. Qualquer commit/push reativa.
- A consulta usa a chave `anon`; o RLS devolve lista vazia sem login, mas a
  consulta chega ao Postgres e conta como atividade.
- Se você preferir não depender do GitHub, qualquer serviço de cron gratuito
  (ex.: cron-job.org) pode chamar a mesma URL diariamente.

## 11. Problemas comuns

**`syntax error at or near ...` com uma linha isolada (ex.: `vehicle jsonb,`)**
O SQL Editor executou apenas um trecho. `vehicle jsonb,` é uma coluna dentro de
`create table public.quotes`; se o erro começa nela, o `create table` ficou de
fora. No editor, faça **Ctrl+A → Delete**, cole o `supabase/schema.sql`
**inteiro** e clique em **Run** sem nada selecionado.

**Posso rodar o schema mais de uma vez?**
Sim. Tabelas usam `create table if not exists`, políticas são recriadas com
`drop policy if exists` e índices usam `create index if not exists`. Uma
execução parcial anterior não impede a próxima.

**`permission denied for table ...`**
Falta a parte **10. Permissões** do schema (os `grant`). Rode o arquivo inteiro
de novo.

**Cadastro entra mas a tela diz "sem perfil"**
O trigger `on_auth_user_created` não rodou. Rode novamente a seção de perfis do
schema (função `handle_new_user` e o trigger).

## Dados na nuvem

Com as variáveis configuradas, **todos os dados operacionais** (produtos,
clientes, veículos, orçamentos, itens e configurações) ficam nas tabelas do
Supabase, isolados por conta via RLS. O mesmo login funciona em outro
computador.

Para levar o que já existe no modo local:

1. Abra o app em **modo local** (sem `.env.local`) e vá em
   **Configurações → Exportar backup**.
2. Configure o Supabase, entre com sua conta aprovada e abra
   **Configurações → Importar backup**.
3. A importação substitui os dados da conta pelos do arquivo.

O backup JSON continua servindo como cópia de segurança e como forma de
transferência entre o modo local e a nuvem.
