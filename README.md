# Cadastro Telecentro

Gestão de pessoas, autenticação, perfis de acesso, fotos, administração, auditoria e backups. Interface React/TypeScript/Vite, API Express.

## Executar localmente

Node.js 22 atualizado ou 24. `npm install`, depois `npm run dev`. Acesse http://localhost:3000. Para produção, `npm run build` e `npm start`.

## Estrutura

- src/components: telas e formulários.
- src/api: cliente da API.
- src/utils: validação e formatação.
- src/assets: logo.
- server.ts: API, autenticação e armazenamento.

## Publicação

GitHub Pages não executa Node.js. O frontend pode ser compilado com `GITHUB_PAGES=true npm run build` e publicado via Actions. Para uso completo, hospede o servidor Node em HTTPS com volume privado persistente (DATA_DIR), SESSION_SECRET forte e acesso inicial administrativo controlado. Para frontend em origem diferente, configure VITE_API_BASE_URL no build e FRONTEND_ORIGIN no servidor. Sem API, o login fica indisponível; nenhum cadastro é simulado.

Não envie CPF, RG, fotos, banco de dados, backups ou segredos ao GitHub. Revise arquivos já rastreados e histórico antes de inserir dados reais. O .gitignore não remove arquivos existentes.
