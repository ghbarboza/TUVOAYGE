# TuVoyage

Aplicação web full-stack para planejamento de viagens em grupo, reunindo gestão financeira, comparação de hospedagens, estimativas de passagens e decisões coletivas em um único painel.

## Funcionalidades

- **Dashboard:** acompanhamento do saldo, parcelas, destinos, hospedagens e pendências do grupo.
- **Gestão financeira:** registro de pagamentos e despesas, envio de comprovantes Pix e conferência de consistência dos dados.
- **Hospedagens:** cadastro de links, cálculo de custo por pessoa e por noite, avaliações em oito critérios e ranking com filtros.
- **Destinos:** estimativas de preços de passagens, histórico, tendências e alertas de preço.
- **Enquetes:** votação simples ou múltipla, prazos e resultados em tempo real.
- **Grupo:** contas individuais, convites, permissões de organizador e participante, notificações e lembretes.

## Tecnologias

| Camada | Tecnologia |
| --- | --- |
| Front-end | HTML, CSS e JavaScript (ES Modules) |
| Back-end | Node.js, HTTP nativo |
| Banco de dados | SQLite (`node:sqlite`) |
| Autenticação | `node:crypto` (scrypt), sessões com cookies HttpOnly |
| Atualizações em tempo real | Server-Sent Events (SSE) |
| Infraestrutura | Docker (opcional) |
| Integração externa | Travelpayouts/Aviasales (opcional) |

O projeto utiliza módulos nativos do Node.js e não possui dependências npm externas nem etapa de build.

## Como executar localmente

Requisito: **Node.js 22.13 ou superior**, com npm.

1. Clone ou baixe este repositório e abra o terminal na pasta que contém `package.json`.
2. Crie o arquivo de configuração local:

   **Windows (PowerShell):**
   ```powershell
   Copy-Item .env.example .env
   ```

   **Linux/macOS:**
   ```bash
   cp .env.example .env
   ```

3. Inicie a aplicação:
   ```bash
   npm start
   ```
4. Acesse [http://localhost:3000](http://localhost:3000). Em um banco novo, com `ADMIN_PASSWORD` vazio, o servidor gera uma senha provisória e a exibe no terminal. A troca é solicitada no primeiro acesso.

Não é necessário executar `npm install`.

### Demonstração

Para experimentar a aplicação com dados de exemplo, execute `npm run seed` antes de iniciar o servidor. Use uma pasta de dados exclusiva para demonstração, configurando `DATA_DIR` no `.env` (por exemplo, `./data/demo`).

**Atenção:** o comando de seed apaga o banco e os uploads existentes na pasta de dados configurada. Não execute sobre dados reais. As credenciais abaixo são exclusivas da demonstração local:

- Usuário: `organizador`
- Senha: `demo12345`

### Desenvolvimento e testes

```bash
npm run dev   # servidor com reinicialização automática
npm test      # testes de ponta a ponta da API com banco temporário
```

## Dados e análise de preços

O modelo de estimativa combina uma base de referência por rota, fatores de aeroporto de origem, sazonalidade e antecedência de compra:

```text
Preço típico = base da rota × fator de origem × sazonalidade × antecedência
```

As observações de preço são ajustadas pelos fatores do modelo. A mediana das bases implícitas é combinada com a referência, usando peso `min(0.85, n/(n+3))`, em que `n` é o número de observações. A interface apresenta faixas estimadas, níveis heurísticos de confiança e projeções mensais. Essas faixas não são intervalos de confiança estatísticos calibrados.

O monitoramento registra estimativas a cada seis horas e pode gerar alertas de queda ou atingimento de metas. A integração opcional com Travelpayouts/Aviasales fornece observações de preços em cache quando um token é configurado.

## Estrutura do projeto

```text
public/             Interface, estilos, gráficos e telas
server/
  index.js          Servidor HTTP
  config.js         Configurações de ambiente
  db.js             Banco SQLite e migrações
  auth.js           Autenticação e sessões
  events.js         Atualizações em tempo real
  scheduler.js      Lembretes e monitoramento
  routes/           Endpoints da API
  flights/          Modelo e monitoramento de passagens
scripts/            Dados de demonstração e testes
.env.example        Modelo de configuração sem credenciais
.gitignore          Exclusões de arquivos locais
Dockerfile          Configuração de contêiner
package.json        Scripts e requisitos do projeto
```

## Configuração e privacidade

O `.env.example` documenta as variáveis disponíveis. Mantenha o `.env` real, bancos SQLite e uploads fora do Git. O `.gitignore` exclui os dados armazenados na pasta padrão `data/`; se usar outra pasta, exclua-a também.

Para implantação, utilize HTTPS, uma senha administrativa forte, armazenamento persistente e backups. Configure `PUBLIC_URL`, `COOKIE_SECURE=1` e, somente se houver proxy confiável, `TRUST_PROXY=1`. Ajuste `HOST` conforme a infraestrutura (por exemplo, `0.0.0.0` em contêiner). Não use credenciais de demonstração em produção.

## Limitações e próximos passos

- A conferência de comprovantes Pix verifica consistência e duplicidade, mas não confirma a entrada de dinheiro no banco. Uma integração bancária seria necessária para isso.
- As estimativas de passagens são aproximadas, não cotações garantidas. O adaptador externo não foi validado contra a API real.
- As notificações atuais dependem do aplicativo aberto; Web Push é uma evolução possível.
- Suporte a múltiplas viagens, recuperação de senha e adequações de privacidade para uso comercial são melhorias futuras.

Projeto em desenvolvimento.
