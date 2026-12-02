# tuvoyage

App para organizar uma viagem em grupo: saldo do grupo, hospedagens avaliadas, destinos com preço aproximado de passagem, enquetes com prazo, avisos e painel geral. Cada amigo entra com a própria conta, em qualquer aparelho.

**Zero dependências.** Servidor em Node 22+ (`node:http`, `node:sqlite`, `node:crypto`) e front-end em JavaScript puro (módulos ES, sem build). Nada de `npm install`.

## Rodar

```bash
node --version            # precisa ser 22.13 ou mais novo
npm run seed              # opcional: dados de exemplo (organizador / demo12345)
npm start                 # http://localhost:3000
npm test                  # teste de ponta a ponta das regras (17 verificações)
```

Sem o `seed`, o primeiro `npm start` cria o organizador e mostra no console o usuário e uma senha provisória (a troca é pedida no primeiro acesso). Configurações em `.env` (veja `.env.example`).

## Como o organizador cadastra os amigos

Em **Grupo > Cadastrar amigo**: nome e usuário (sugerido automaticamente). O app gera uma senha provisória e uma mensagem de convite pronta (copiar ou abrir no WhatsApp). No primeiro acesso a pessoa é obrigada a escolher a própria senha. É o mesmo modelo de cadastro de promotores do Involves: quem administra cria o login, o usuário assume depois. O organizador também redefine senha, promove outro organizador e remove pessoas. O limite de pessoas é configurável (padrão 12, máximo 50).

## O que cada exigência virou

| Pedido | Como está implementado |
|---|---|
| Saldo do grupo atualizado por comprovante Pix | Envio de comprovante com valor, data, **ID da transação (E2E)**, chave do recebedor e arquivo. O servidor confere: formato do E2E (32 caracteres, data embutida válida), data do pagamento × data do ID, chave × chave do grupo, nome, arquivo anexado, duplicidade do ID, valor máximo. Tudo certo = **confirmado na hora** e o saldo muda para todos em tempo real. Qualquer divergência = "em conferência" e o organizador confirma ou recusa. Saldo = recebido confirmado − despesas do grupo. |
| Links de hospedagem | Airbnb, Booking, Decolar e outros, com detecção do site e bloqueio de link duplicado. Preço total, noites, capacidade, foto e observações; custo por pessoa e por noite calculado. Status: em análise, finalista, escolhida, descartada. |
| Notas e ranking por critério | 8 critérios (localização, custo-benefício, conforto, limpeza, comodidades, lazer e clima, cabe o grupo, segurança), nota de 0 a 5 em passos de 0,5, comentários, e **todos veem as notas de todos** (gráfico de bolinhas por critério). O painel de ranking permite combinar critérios, filtrar por site e nota mínima e ordenar por preço. |
| Contas | Login e senha (scrypt), sessões em cookie HttpOnly, foto de perfil, limite de pessoas, papéis (organizador / participante). |
| Passagens e destinos | Ver abaixo. |
| Enquetes em tempo real | Prazo obrigatório, voto único ou múltiplo, resultado ao vivo (SSE), quem viu / quem votou, encerramento automático no prazo com aviso do resultado. |
| Notificações | Sino dentro do app + aviso do navegador. Lembretes automáticos de enquete (48 h, 24 h, 6 h e 1 h antes, diferenciando "não viu" de "viu e não votou"), cobrança manual com um toque, avisos de parcela (vence em 3 dias, amanhã, hoje, atrasada 1, 3, 7... dias) e aviso ao organizador de atrasos. Só entre 8h e 21h, e nunca repete (chave de deduplicação). |
| Painel principal | Painel de embarque: destino, data, hospedagem, caixa, enquetes e grupo, cada um com situação. Abaixo: o que falta **você** fazer, saldo e quem está em dia, enquetes abertas, melhores hospedagens, destinos e movimento do grupo. |

## Passagens: modelo, base de referência e monitoramento

**Modelo de aproximação** (`server/flights/model.js`):

```
preço típico = base da rota × fator da cidade de saída × sazonalidade do mês da ida × antecedência da compra
```

- **Base de referência** (`reference.js`): 45 destinos (Brasil e exterior) com preço típico de ida e volta saindo de São Paulo, 9 curvas de sazonalidade por região, fator por aeroporto de saída e duas curvas de antecedência (doméstico e internacional, com "ponto doce" de 2 a 4 meses). **São estimativas editoriais minhas, não cotações**: servem de ponto de partida e devem ser revistas por você.
- **Correção por dados reais**: cada preço visto (botão "Vi esse preço" ou provedor ao vivo) é "desfeito" da sazonalidade e da antecedência da época e a mediana dessas bases é misturada com a base de referência (peso n/(n+3), no máximo 85%).
- **Faixa e confiança**: a faixa mín–máx abre mais quando há poucos dados, quando a viagem está muito longe ou muito perto. Confiança baixa (só referência), média (1–2 observações) ou alta (3+).
- A tela mostra o gráfico de preço típico nos próximos 12 meses (mês mais barato destacado) e o passo a passo do cálculo ("Como estimamos").

**Monitoramento**: a cada 6 horas o servidor guarda uma foto do preço estimado de cada destino em aberto, mostra a tendência e avisa o grupo quando cai mais de 8% ou quando chega na meta que alguém definiu.

**Preço ao vivo (opcional)**: `server/flights/live.js` consulta a API de dados da Travelpayouts/Aviasales (preços em cache) quando `TRAVELPAYOUTS_TOKEN` está definido. **Esse adaptador foi escrito pela documentação pública e não foi testado contra a API real** (este ambiente não tem acesso a ela). A API self-service da Amadeus, que era a escolha óbvia, foi desativada em 2026. Tem viés para preços baixos (são as ofertas mais baratas já vistas), então entra só como mais uma observação, com o mesmo peso das manuais.

## Arquitetura

```
server/
  index.js           servidor HTTP, sessões, CSRF por Origin, cabeçalhos de segurança
  db.js              SQLite (node:sqlite), migrações versionadas, dinheiro em centavos
  auth.js            sessões, limite de tentativas de login, primeiro organizador
  events.js          tempo real por Server-Sent Events
  notify.js          notificações com deduplicação + feed de atividade
  scheduler.js       lembretes de enquete/pagamento, fechamento de enquetes, monitor de preços
  routes/            members, money, stays, polls, destinations, misc (GET /api/state)
  flights/           reference, model, live, monitor
public/              front-end sem build (js/views/*, css/*, manifest PWA)
scripts/             seed-demo.js, smoke-test.js
```

- **Estado único**: `GET /api/state` devolve tudo o que o usuário pode ver; mutações disparam um evento SSE e cada aparelho busca o estado de novo. Simples, consistente e suficiente para grupos de até 50 pessoas.
- **Privacidade**: comprovantes e dados do Pix só aparecem para quem enviou e para o organizador; fotos de perfil e comprovantes ficam fora do `public/` e exigem login.
- **Segurança**: senhas com scrypt, tempo de resposta igual para usuário inexistente, limite de tentativas, sessões revogadas ao trocar/redefinir senha ou remover a pessoa, arquivos validados por assinatura, CSP restritiva.

## Publicar para os amigos usarem

Precisa de um servidor Node 22+ com **disco persistente** (o banco e os arquivos ficam em `DATA_DIR`). Exemplos: Fly.io, Railway ou Render com disco (use o `Dockerfile`). Defina `PUBLIC_URL`, `TRUST_PROXY=1`, `COOKIE_SECURE=1` e `ADMIN_PASSWORD`. Faça backup da pasta `DATA_DIR`. Os usuários podem "instalar" o site na tela inicial do celular (manifesto PWA incluído).

## O que ainda não existe (e o caminho)

- **Confirmação bancária real do Pix**: hoje a conferência é de consistência do comprovante (e o organizador sempre pode revogar). Prova de que o dinheiro entrou exige o extrato ou um PSP com webhook (Efí, Mercado Pago, Asaas...). O ponto de integração é `routes/money.js` (`checkReceipt`).
- **Avisos com o app fechado**: hoje são avisos dentro do app e do navegador aberto. Próximo passo: Web Push (service worker) e e-mail/WhatsApp pelos mesmos pontos de `notify.js`.
- **Para virar produto/CNPJ**: o esquema já é simples de multiplicar por viagem (adicionar `trip_id` nas tabelas e uma tabela de viagens e participações), migrar de SQLite para Postgres, login por e-mail/telefone com recuperação de senha, termos de uso e política de privacidade (LGPD: comprovantes Pix são dado pessoal), e cobrança.
- Sem modo escuro; fontes vêm do Google Fonts (com fallback do sistema).
