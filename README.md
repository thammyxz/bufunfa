# Bufunfa

App pessoal de finanças para iPhone (PWA: instala pelo Safari, sem App Store). Mostra quanto você tem **livre para gastar**, o que vai vencer nos próximos 30 dias e para onde foi o dinheiro. Os gastos entram sozinhos pelas notificações do banco e pelo Open Finance.

Feito para **uma pessoa só**: cada instalação tem o próprio banco de dados e só o dono entra.

## Como ele é

Prints do modo de demonstração (dados inventados).

<table>
  <tr>
    <td align="center" width="33%"><img src="docs/prints/01-resumo.png" alt="Resumo: saldo livre, cofrinhos e o mês" width="240"><br><sub><b>Resumo</b>: livre para gastar, cofrinhos e o mês</sub></td>
    <td align="center" width="33%"><img src="docs/prints/02-lancamentos.png" alt="Lançamentos do mês com categorias" width="240"><br><sub><b>Lançamentos</b>: entram sozinhos, já com categoria</sub></td>
    <td align="center" width="33%"><img src="docs/prints/03-faturas.png" alt="Faturas dos cartões e parcelas em andamento" width="240"><br><sub><b>Faturas</b>: limite livre e parcelas em andamento</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/prints/04-viagem.png" alt="Viagem planejada com monitor de passagem e de hospedagem" width="240"><br><sub><b>Gastos futuros</b>: viagem com monitor de passagem e hospedagem</sub></td>
    <td align="center"><img src="docs/prints/05-produto.png" alt="Monitor de preço de um produto" width="240"><br><sub><b>Monitor de preço</b>: menor preço do dia e gráfico</sub></td>
    <td align="center"><img src="docs/prints/06-como-pagar.png" alt="Posso comprar? com o preço do dia" width="240"><br><sub><b>Posso comprar?</b>: a IA diz como pagar</sub></td>
  </tr>
</table>

<p align="center"><img src="docs/prints/07-computador.png" alt="Resumo no computador, modo noturno" width="820"><br><sub>No computador, com o modo noturno</sub></p>

## O que ele faz

- **Resumo:** saldo dos bancos, separado em livre e guardado nos cofrinhos, mais previsão dos próximos 30 dias. Avisa se a conta vai ficar negativa e quanto tirar do cofrinho.
- **Lançamentos automáticos:**
  - por um atalho do iPhone que lê as notificações do Inter, Nubank e Mercado Pago;
  - pelo Open Finance (Pluggy), com gastos, ganhos, parcelas e saldo.
- **Parcelas sempre uma por mês**, nunca o valor cheio.
- **Planejar:**
  - limite do mês;
  - faturas dos cartões;
  - contas fixas e assinaturas, detectadas sozinhas;
  - metas e cofrinhos;
  - evolução mês a mês.
- **Calendário:** mostra o que saiu e o que vence em cada dia.
- **Gasto dividido:** só a sua parte conta. O app lembra quem te deve e, quando a pessoa paga, o Pix recebido não conta como ganho.
- **IA (opcional, Claude):**
  - dá nome limpo e categoria às lojas novas;
  - responde perguntas ("quanto gastei com Uber?");
  - faz a retrospectiva do mês;
  - tem o "Posso comprar?".
- **Gastos futuros e monitores de preço:** planeje uma viagem ou uma compra (a IA estima os valores) e veja quanto guardar por mês. Todo dia o app procura:
  - os dias com a **passagem** mais barata (Aviasales e Google Flights);
  - a **hospedagem** mais barata com nota boa, nas datas da passagem (Google Hotels);
  - o menor preço de um **produto** novo (Google Shopping e Kabum!), com o botão "Como pagar?".

  Avisa quando o preço cai ou chega no valor que você escolher.
- **Avisos no iPhone:** fatura vencendo, conta que vai ficar negativa e resumo de domingo.
- **Siri:** "E aí Siri, quanto está livre?".
- **Outros:**
  - Face ID para abrir;
  - modo noturno;
  - layout próprio no computador, com atalhos de teclado;
  - planilha para baixar.

## O que você precisa

| | Para quê | Custo |
|---|---|---|
| Computador com [Node.js 22+](https://nodejs.org) e [Git](https://git-scm.com) | publicar o app | grátis |
| Conta no [Supabase](https://supabase.com) | banco de dados, login e funções do servidor | o plano grátis basta |
| Conta na [Vercel](https://vercel.com) | hospedar o app | o plano grátis basta |
| iPhone com iOS 16.4 ou mais novo | usar o app e receber avisos | |
| *Opcional:* conta na [Pluggy](https://pluggy.ai) e no Meu Pluggy | Open Finance (bancos entram sozinhos) | veja os planos |
| *Opcional:* chave da API do Claude no [Anthropic Console](https://console.anthropic.com) | IA | paga pelo uso (centavos por mês) |
| *Opcional:* iOS 27 | atalho que lê as notificações do banco | |
| *Opcional:* contas na [Travelpayouts](https://www.travelpayouts.com) e na [SerpApi](https://serpapi.com) | monitor de passagens (calendário de preços e Google Flights) | grátis (a SerpApi dá 250 buscas por mês) |

## Passo a passo

### 1. Baixar o código

```bash
git clone https://github.com/SEU-USUARIO/bufunfa.git
cd bufunfa
npm install
```

### 2. Criar os tokens

- **Supabase:** em [supabase.com/dashboard/account/tokens](https://supabase.com/dashboard/account/tokens), crie um *access token*.
- **Vercel:** em [vercel.com/account/tokens](https://vercel.com/account/tokens), crie um token.
- *Opcional:* **Pluggy**. No [painel da Pluggy](https://dashboard.pluggy.ai), crie uma aplicação e copie o *Client ID* e o *Client Secret*.
- *Opcional:* **Claude**. No [Anthropic Console](https://console.anthropic.com/settings/keys), crie uma chave.

Os tokens **nunca** vão para o código. Eles só são lidos de variáveis de ambiente na hora de publicar.

### 3. Primeira publicação

**Windows (PowerShell).** Com `-Salvar`, os tokens do Supabase e da Vercel ficam guardados criptografados para o seu usuário do Windows (`%APPDATA%\financas\tokens.json`). Nas próximas vezes não precisa digitar nada.

```powershell
$env:SUPABASE_ACCESS_TOKEN = 'sbp_...'
$env:VERCEL_TOKEN = '...'
$env:APP_EMAIL = 'voce@exemplo.com'     # seu login no app
$env:APP_PASSWORD = 'uma senha forte'   # sua senha no app
$env:APP_NOME = 'Ana'                   # seu nome na saudação
# opcionais:
$env:PLUGGY_CLIENT_ID = '...'
$env:PLUGGY_CLIENT_SECRET = '...'
$env:ANTHROPIC_API_KEY = 'sk-ant-...'
$env:TRAVELPAYOUTS_TOKEN = '...'   # monitor de passagens
$env:SERPAPI_KEY = '...'           # monitor de passagens

powershell -ExecutionPolicy Bypass -File scripts\publicar.ps1 -Salvar
```

**Mac ou Linux:**

```bash
export SUPABASE_ACCESS_TOKEN=sbp_... VERCEL_TOKEN=... \
  APP_EMAIL=voce@exemplo.com APP_PASSWORD='uma senha forte' APP_NOME=Ana
# opcionais: PLUGGY_CLIENT_ID, PLUGGY_CLIENT_SECRET, ANTHROPIC_API_KEY, TRAVELPAYOUTS_TOKEN, SERPAPI_KEY
node scripts/setup-supabase.mjs && npm run build && node scripts/deploy-vercel.mjs
```

O que a publicação faz, sozinha:

1. Cria o projeto "financas" no Supabase, em São Paulo, ou reaproveita o que já existe.
2. Aplica o banco de dados (`supabase/migrations/`).
3. Cria o seu login e **desliga o cadastro de novas contas**, para que só você entre.
4. Guarda as chaves da Pluggy e da IA no servidor, depois de testar se funcionam.
5. Agenda a busca dos bancos a cada 6 horas e os avisos diários às 9h.
6. Cria as chaves dos avisos do iPhone.
7. Publica as funções do servidor (`ingest`, `pluggy`, `ai` e `avisos`).
8. Gera o app e publica na Vercel. No fim, mostra o endereço, que também fica salvo em `.vercel-url`.

> **Publique duas vezes na primeira vez.** Na segunda, o servidor fica sabendo o endereço do app, que os avisos do iPhone usam.

### 4. Instalar no iPhone

1. Abra o endereço que a publicação mostrou no **Safari**.
2. Toque em **Compartilhar** e depois em **Adicionar à Tela de Início**.
3. Abra o app pela tela de início e entre com o e-mail e a senha do passo 3.

### 5. Configurar dentro do app (Ajustes)

- **Avisos no iPhone:** toque em "Ativar avisos". Só funciona com o app aberto pela tela de início.
- **Face ID:** ligue "Pedir Face ID para abrir".
- **Atalho do iPhone (iOS 27):** toque em "Gerar código" e siga "Como configurar". O atalho manda cada notificação do Inter, Nubank e Mercado Pago para o app. Em "Testar o texto de uma notificação" dá para ver se um texto é entendido.
- **Bancos conectados (Pluggy):** toque em "Conectar bancos" e autorize pelo Meu Pluggy. A autorização vale por um ano. O que já veio pela notificação não duplica.
- **Siri:** siga "Perguntar à Siri quanto está livre". É um segundo atalho, que usa o mesmo link com `&q=livre` no fim.
- **Categorias, contas e cartões:** edite à vontade. O app aprende: quando você troca o nome ou a categoria de uma loja, as próximas compras dela já entram certas.

### 6. Atualizar depois

Baixe as novidades (`git pull`) e publique de novo:
- **Windows:** `scripts\publicar.ps1`, sem precisar digitar nenhum token.
- **Mac ou Linux:** os três comandos do passo 3.

Depois, feche e abra o app no iPhone. A versão publicada aparece em Ajustes.

## Usar no computador

O mesmo endereço funciona no navegador do computador. A partir de 1000 px de largura, o app mostra um menu lateral e as telas em colunas.

Atalhos de teclado:

| Tecla | O que faz |
|---|---|
| **N** | lançar |
| **/** | buscar |
| **← →** | trocar o mês |
| **1 a 4** | trocar de aba |
| **Esc** | fechar a janela aberta |

## Desenvolvimento

```bash
npm run dev               # app local, ligado ao seu Supabase (precisa do .env.local que a publicação grava)
VITE_DEMO=1 npm run dev   # app com dados de exemplo, sem servidor nenhum
npx vitest run            # testes
npm run build             # gera dist/
```

No Windows, o modo de exemplo fica assim: `$env:VITE_DEMO='1'; npm run dev`.

### Como o código está organizado

- **`src/`**: o app (React + Vite + TypeScript).
  - `screens/`: as telas (Resumo, Lançamentos, Planejar, Revisar, Ajustes).
  - `components/`: as peças (editor de lançamento, calendário, gráficos…).
  - `index.css`: o visual. As regras de design estão em `DESIGN.md` e `PRODUCT.md`.
- **`supabase/migrations/`**: o banco (Postgres), com segurança por linha (RLS). Cada linha só é visível para a dona.
- **`supabase/functions/`**: funções do servidor (Deno).
  - `ingest`: recebe as notificações do atalho e responde à Siri.
  - `pluggy`: Open Finance (conexão, webhook e busca a cada 6 h).
  - `ai`: perguntas, retrospectiva, "Posso comprar?" e categorização.
  - `avisos`: notificações diárias no iPhone.
- **`supabase/functions/_shared/`**: regras usadas pelo app e pelo servidor.
  - `parser.ts`: lê o texto das notificações. Um banco ou formato novo é uma regra nova aqui, mais um teste em `tests/parser.test.ts`.
  - `categorize.ts`: palavras-chave por categoria.
  - `openfinance.ts`: converte os dados da Pluggy. Por exemplo, as parcelas que o Inter manda todas na data da compra são espalhadas, uma por mês.
  - `plan.ts`: faturas, contas fixas e metas.
  - `forecast.ts`: previsão dos próximos 30 dias.
- **`scripts/`**:
  - `setup-supabase.mjs`, `deploy-vercel.mjs` e `publicar.ps1`: publicação.
  - `backup.mjs` e `backup.ps1`: backup opcional, num `.7z` com senha (variáveis `BACKUP_PASSWORD` e `BACKUP_DIR`).

## Segurança

- **Fora do git:** tokens e chaves. Eles ficam em variáveis de ambiente, nos *secrets* do Supabase ou criptografados no Windows (DPAPI).
- **Gravados pela publicação e ignorados pelo git:** `.env.local`, que guarda o endereço e a chave pública do Supabase, mais o seu nome; `supabase/.project-ref` e `.vercel-url`.
- **Login:** só o login criado na publicação entra, porque o cadastro de novas contas fica desligado.
- **Atalho e Siri:** usam um código secreto próprio, que você gera em Ajustes. Se vazar, gere outro: o antigo para de funcionar na hora.
- **Webhook da Pluggy e tarefas agendadas:** são conferidos com chaves aleatórias guardadas no banco.
