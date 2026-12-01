# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Uma pessoa só: a dona do app, no Brasil, usando no iPhone (PWA aberto pelo ícone da tela de início, quase sempre com uma mão, em momentos curtos do dia). Não é técnica. O trabalho dela: saber de relance quanto tem, quanto está livre na conta, o que vai vencer e para onde o dinheiro foi, e corrigir/lançar coisas rapidamente.

## Product Purpose

App de finanças pessoais privado chamado **Bufunfa**. Junta automaticamente Inter, Nubank e Mercado Pago (Open Finance via Pluggy) e notificações do iPhone, e transforma isso em respostas simples: saldo livre, cofrinhos, faturas, previsão dos próximos 30 dias, limite do mês, metas. Sucesso = abrir, entender a situação em segundos e fechar, sem planilha.

## Positioning

Feito sob medida para uma pessoa: conhece os bancos, cartões, cofrinhos, salário do MEI e contas fixas dela, e fala com ela em português simples. Não é um app genérico de mercado.

## Operating Context

- Abre várias vezes por semana, rápido; recebe avisos diários às 9h (web push).
- Telas: Resumo (painel), Lançamentos, Planejar (Orçamento, Faturas, Fixos, Metas, Evolução), Revisar, Ajustes. Botão + para lançar rápido.
- Face ID local para abrir; "olhinho" esconde valores.
- IA: "Pergunte à IA", "Posso comprar?", retrospectiva mensal em formato stories.

## Capabilities and Constraints

- React + TypeScript + Vite, PWA no Vercel, Supabase. Sem App Store.
- Parcelas sempre como valor da parcela por mês, nunca o total.
- Orçamento é UM limite geral por mês, não por categoria.
- Valores em reais no formato brasileiro (R$ 1.234,56).

## Brand Commitments

- Nome: **Bufunfa** (gíria brasileira para dinheiro), escolhido pela dona.
- Voz: português do Brasil, simples, sem jargão financeiro ou técnico, direto.
- A dona pediu um visual novo com a personalidade do nome; o visual "cédula" anterior está descartado como direção.

## Evidence on Hand

Dados reais da dona no Supabase. Nada de depoimentos, clientes ou números inventados.

## Product Principles

1. Responder "quanto posso gastar?" antes de qualquer outra coisa.
2. Menos na tela: cada tela mostra o essencial e esconde detalhes até serem pedidos.
3. Achar as coisas sem pensar: caminhos óbvios, rótulos claros.
4. Prático e direto ao ponto, com personalidade, nunca sem graça.
5. Privado: nada sai do controle da dona.
