# Roteiro da demonstração

1. Execute `pnpm db:setup` e `pnpm dev`. Abra o dashboard e entre com `admin` e `demo-flags`.
2. Configure e abra a Central de Pedidos em outra aba. No dashboard, selecione **Central de Pedidos → Feature flags → UAT3**. [Configuração da Central de Pedidos](../apps/central-de-pedidos/README.md)
3. Ative `pedidos-prioritarios` e informe o motivo. A Central passa a permitir marcar novos pedidos como prioritários. Desative a flag e confira a remoção da opção. Em **Auditoria**, confira as duas operações e as revisões.
4. Em **E-commerce Core → Feature flags**, abra **Nova portabilidade → Segmentação** e **Novo checkout → Rollout** para consultar as regras e os percentuais por ambiente. Em **Comparar**, confira as diferenças entre ST1 e UAT3.
5. Em **Banner promocional → Ambientes**, acione o Kill Switch em UAT3. Em **Histórico**, gere uma prévia da revisão anterior e restaure a configuração com um novo motivo.
6. Abra **Configurações** para registrar um PR simulado com uma chave desconhecida. Registre um deployment simulado no Azure DevOps em UAT3 e confira a versão em **Ambientes**.
7. Entre como `dev` e abra **Pagamento Bemobi → Ambientes**. Edite a configuração em ST1 e UAT3; esse perfil gerencia projetos, ambientes e flags, inclusive PROD. Repita com `qa` para alterar exclusivamente a ativação em qualquer ambiente, mantendo os outros campos somente para consulta. Use `viewer` para consultar, `lead` para gerenciar recursos e abrir o histórico, a **Auditoria** e a **Visão geral**, e `admin` para também gerenciar usuários e integrações. As alterações em PROD exigem confirmação adicional.
8. Como `admin`, abra **Usuários → Novo usuário** e cadastre uma conta com nome, login, senha inicial e perfil. Confira o registro em **Auditoria** e entre com a nova conta para verificar seu acesso. Na tela **Usuários**, também é possível alterar o perfil das contas cadastradas.
9. Na nova conta, abra **Configurações → Alterar senha**. Informe a senha atual e confirme a nova senha. A sessão que fez a alteração continua ativa, e as sessões anteriores passam a exigir novo login.
