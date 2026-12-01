# Central de Pedidos

Aplicativo Vue 3 independente para registrar pedidos, marcar prioridades e avançar de **Recebido** para **Em preparo** e **Concluído**. Os pedidos de exemplo e os criados no formulário ficam no navegador. As feature flags são avaliadas pela API do Switch Control.

## Rodar no workspace

Com a plataforma em execução, use Node.js 22.16 a 24 e pnpm 10.11.0. Na raiz do workspace, rode:

```sh
pnpm install --frozen-lockfile
pnpm --filter @feature-control/central-de-pedidos run setup
pnpm --filter @feature-control/central-de-pedidos dev
```

Abra a [Central de Pedidos](http://127.0.0.1:5174). O `setup` cadastra o projeto e as flags ausentes pela API administrativa, usando a conta local de demonstração. Ele grava a client key pública de UAT3 em `apps/central-de-pedidos/.env.local`. Ao rodar novamente, o comando preserva valores de flags e o arquivo local existente.

Se a API ou as credenciais locais forem personalizadas, passe `FEATURE_CONTROL_API_URL`, `FEATURE_CONTROL_ADMIN_USER` e `FEATURE_CONTROL_ADMIN_PASSWORD` como variáveis da sessão que executa o setup. Ao trocar de instância ou ambiente, atualize a chave e o escopo no `.env.local` com os valores exibidos na aba **Ambientes** do projeto. O [.env.example](.env.example) lista os campos usados pelo aplicativo.

## Testar as flags

1. Deixe a Central de Pedidos aberta até o cabeçalho indicar **UAT3 · API**.
2. No [dashboard](http://localhost:3000), abra **Central de Pedidos → Feature flags** e selecione **UAT3**.
3. Ative `pedidos-prioritarios`. O formulário passa a exibir **Marcar como prioritário**. Registre um pedido marcado e confira a etiqueta na fila. Desative a flag para remover a opção dos próximos pedidos.
4. Abra `limite-de-unidades` e selecione a aba **Ambientes**. Na configuração de **UAT3**, habilite a flag, defina o **Valor ativo** como `25` e salve. O formulário muda o limite de 10 para 25 e aceita um pedido com, por exemplo, 15 unidades. Ao desabilitar a flag, novos pedidos voltam ao limite de 10.

O SDK sincroniza a cada dois segundos. Em caso de indisponibilidade, ele pode usar o cache em memória por até 30 segundos e depois usa os valores padrão. Pedidos já registrados preservam seus dados.

## Publicar no Render

O [Blueprint do workspace](../../render.yaml) inclui este aplicativo como site
estático. Use a raiz do repositório para o build `npm run build:central-de-pedidos`
e publique `apps/central-de-pedidos/dist`.

Execute o setup com `FEATURE_CONTROL_API_URL` apontando para a API publicada.
No site, configure `VITE_FLAGS_API_URL` com essa mesma URL,
`VITE_FLAGS_PROJECT=central-de-pedidos`, `VITE_FLAGS_ENVIRONMENT=UAT3` e
`VITE_FLAGS_CLIENT_KEY` com a chave pública de UAT3 criada pelo setup. Adicione
a origem HTTPS do site ao `CORS_ORIGINS` da API, preservando a origem do dashboard.
As variáveis do Vite são incorporadas no build; publique novamente se alterá-las.

## Publicar no Render

O [Blueprint do workspace](../../render.yaml) inclui este aplicativo como site
estático. Use a raiz do repositório para o build `npm run build:central-de-pedidos`
e publique `apps/central-de-pedidos/dist`.

Execute o setup com `FEATURE_CONTROL_API_URL` apontando para a API publicada.
No site, configure `VITE_FLAGS_API_URL` com essa mesma URL,
`VITE_FLAGS_PROJECT=central-de-pedidos`, `VITE_FLAGS_ENVIRONMENT=UAT3` e
`VITE_FLAGS_CLIENT_KEY` com a chave pública de UAT3 criada pelo setup. Adicione
a origem HTTPS do site ao `CORS_ORIGINS` da API, preservando a origem do dashboard.
As variáveis do Vite são incorporadas no build; publique novamente se alterá-las.

## Levar o exemplo para outro projeto Vue

1. Cadastre seu projeto no dashboard, crie as flags com os tipos esperados pelo aplicativo e copie a client key pública na aba **Ambientes**.
2. Configure o plugin com o slug do projeto, a chave do ambiente e o intervalo de atualização. Registre-o uma vez na raiz da aplicação. [src/flags.ts](src/flags.ts) · [src/main.ts](src/main.ts)
3. Leia as flags no ponto em que o comportamento muda. O exemplo usa `useFeatureFlag<boolean>` para exibir um controle e `useFeatureFlag<number>` para aplicar uma regra no formulário. [src/App.vue](src/App.vue)

O exemplo usa os pacotes do próprio workspace. Para consumir o SDK em outro repositório, disponibilize esses pacotes pelo canal de distribuição da equipe, como um registro interno.

O Vite encaminha apenas a rota de avaliação para a API durante o desenvolvimento. Fora desse servidor, use um proxy que encaminhe a mesma rota ou configure `VITE_FLAGS_API_URL` e adicione a origem da aplicação ao CORS da plataforma. As flags de navegador controlam a experiência do usuário. A API de pedidos de um sistema real deve aplicar suas próprias regras de negócio.
