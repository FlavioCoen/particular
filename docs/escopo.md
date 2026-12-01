# Orçamentos — Escopo do Produto (v1)

Aplicativo para montar, enviar e acompanhar orçamentos de uma loja que **instala**
produtos (com veículo, prazo e mão de obra) e também **vende direto ao balcão**
(sem veículo).

## Evolução: múltiplas lojas

O app está evoluindo para atender **várias lojas**, cada uma com login e dados
isolados:

- Frontend no **GitHub Pages**.
- **Supabase** (Postgres + Auth) para contas, aprovação e dados.
- Cadastro aberto com **aprovação manual** do administrador.
- Isolamento por conta via **Row Level Security (RLS)**.

Configuração em [`supabase.md`](supabase.md).

## Decisões fechadas

| Tema | Decisão |
|---|---|
| Uso | 90% no celular; layout responsivo (celular/tablet) com barra inferior; PC também suportado |
| Dados | **Supabase** (Postgres) por conta; modo local (IndexedDB) quando não configurado |
| Preço | Margem sobre a venda: `preço = custo ÷ (1 − margem% − imposto%)` |
| Hospedagem | Estático no **GitHub Pages**, sem servidor próprio |
| Sincronização | Contas na nuvem via Supabase; backup JSON como segurança e transferência |

> **Por que margem sobre a venda?** Com custo R$ 100, margem 30% e imposto 8%,
> o preço correto é R$ 161,29. No markup (custo × 1,3) o lucro real seria ~18%,
> não os 30% digitados.

## Tipos de item do catálogo

| Tipo | Cobrança | Campos |
|---|---|---|
| **Unitário** | quantidade × preço | custo, margem, imposto, preço final |
| **Por área** (película) | largura × altura → cm² × R$/cm² | custo do rolo, medidas do rolo, perda, margem, imposto |
| **Serviço** | hora × valor/hora ou valor fixo | valor de venda, custo interno, margem resultante |

### Cálculo de película

```
área do rolo (cm²) = largura_cm × comprimento_cm
custo/cm² = custo_do_rolo ÷ (área_do_rolo × (1 − perda%))
preço/cm² = custo/cm² ÷ (1 − margem% − imposto%)
preço do item = (largura × altura) × preço/cm²
```

Exemplo: rolo 1,52 m × 30 m (456.000 cm²), custo R$ 900, perda 10%,
margem 45%, imposto 8% → R$ 0,00467/cm². Um vidro de 100 × 60 cm (6.000 cm²)
sai por R$ 28,00. O app mostra também o equivalente em R$/m².

## Orçamento

- **Tipo**: venda direta (balcão) ou instalação/serviço.
- **Cliente**: nome, telefone (WhatsApp), documento, e-mail, endereço.
- **Veículo** (opcional em qualquer tipo): placa, marca, modelo, ano, cor.
  O tipo “instalação” já abre o bloco; o tipo “balcão” permite incluir.
- **Itens**: produtos/serviços do catálogo ou item avulso.
  - Película: o vendedor digita só largura × altura; o app calcula cm², m² e preço.
- **Condições**: prazo de entrega (dias), validade (dias), deslocamento,
  desconto, observações.
- **Pagamento**: forma (Pix, dinheiro, cartão, transferência), parcelas,
  sinal/entrada e taxa de cartão opcional.
- **Totais**: subtotal, desconto, deslocamento, acréscimo de cartão, total,
  sinal, saldo, custo, imposto estimado, lucro e margem real (interno).

### Status

```
Rascunho → Enviado → Aprovado / Recusado → Concluído
                   ↘ Cancelado
```

## Telas

1. **Painel** — indicadores do mês, orçamentos recentes, atalhos.
2. **Orçamentos** — busca por cliente/placa/número, filtro por status e tipo.
3. **Novo/editar orçamento** — formulário com resumo de totais fixo.
4. **Visualizar orçamento** — ações: PDF/impressão, WhatsApp, aprovar,
   recusar, duplicar, excluir.
5. **Impressão** — A4 com logo, dados da empresa, itens e assinaturas.
6. **Produtos** — catálogo com os três tipos e calculadora de rolo.
7. **Clientes** — clientes salvos automaticamente, com histórico.
8. **Configurações** — empresa, padrões de cálculo e backup.

## Regras e detalhes

- Numeração anual: `2026-0001`, `2026-0002`…
- Itens guardam uma **cópia** do preço no momento do orçamento (histórico imutável).
- Imposto é global (configurações), com possibilidade de sobrescrever por produto.
- Itens do catálogo podem ter preço final digitado manualmente; o app mostra
  a margem resultante.
- Desconto do orçamento não pode passar do subtotal.
- Orçamento vencido é sinalizado na lista (validade).
- Backup JSON inclui empresa, catálogo, clientes, veículos e orçamentos.

## Fora do v1

Estoque de rolos, nota fiscal, financeiro completo, assinatura digital,
catálogo com fotos e envio automático de PDF pelo WhatsApp (o link abre a
conversa; o PDF é anexado manualmente). A parte de **multiusuário e
sincronização em nuvem** foi entregue na evolução com Supabase.

## Roadmap sugerido

1. **v1** — este escopo.
2. **v1.1** — PWA instalável, impressão de ordem de serviço, etiquetas.
3. **v2** — entregue: Supabase (login, aprovação, dados por conta e painel de admin).
4. **v3** — estoque de rolos, financeiro, nota fiscal e atualização em tempo real.
