# Cadastro Telecentro

Gestão de pessoas, autenticação, perfis de acesso, fotos, administração, auditoria e backups. Interface React/TypeScript/Vite, API Express.

## Executar localmente

Use Node.js 22 atualizado ou 24. Execute `npm ci` e `npm run dev`, depois abra http://localhost:3000. No primeiro acesso, crie a conta de administrador. Para executar a versão compilada, use `npm run build` e `npm start`.

## Estrutura

- src/components: telas e formulários.
- src/api: cliente da API.
- src/utils: validação e formatação.
- src/assets: logo.
- server.ts: API, autenticação e armazenamento.

## Publicação

1. Em **Settings → Pages → Build and deployment → Source**, selecione **GitHub Actions**. O workflow **Publicar Cadastro Telecentro** compila e publica a interface em cada atualização da `main`.
2. Para habilitar login, cadastro e administração, hospede o servidor Node.js em HTTPS com `npm ci`, `npm run build` e `npm start`. Configure `DATA_DIR` em um volume privado persistente e `SESSION_SECRET` com um valor aleatório forte. Faça o primeiro acesso em ambiente restrito para criar o administrador antes de disponibilizar o servidor.
3. No servidor da API, configure `FRONTEND_ORIGIN=https://danielsolizds.github.io`. Em **Settings → Secrets and variables → Actions → Variables**, defina `VITE_API_BASE_URL` como a URL HTTPS da API, sem o sufixo `/api`. Execute novamente o workflow de publicação após alterar a variável.

O servidor Node.js também pode servir a interface e a API no mesmo endereço. Para essa modalidade, compile sem `GITHUB_PAGES` e deixe `VITE_API_BASE_URL` e `FRONTEND_ORIGIN` vazios.

Não envie CPF, RG, fotos, banco de dados, backups ou segredos ao GitHub. Revise arquivos já rastreados e histórico antes de inserir dados reais. O .gitignore não remove arquivos existentes.
