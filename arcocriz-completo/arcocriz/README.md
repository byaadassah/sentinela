# ArcoCriz — Hospital da Criança

Sistema de triagem infantil, atendimento, painel médico, medicações/altas, almoxarifado e TV de chamadas.

## Como rodar

```bash
npm install     # só na primeira vez (instala express e cors)
npm start       # abre em http://localhost:3000 (ou na próxima porta livre)
npm test        # testa a escolha automática de porta
```

Usuários de exemplo (em `backend/db.json`): `atendimento`, `triagem`, `medico`, `almoxarifado` — senha `1234`.

## Estrutura

- `backend/server.js` — API (login, pacientes, triagens, consultas, altas, estoque, TV)
- `backend/db.json` — banco de dados em arquivo
- `frontend/` — páginas (index = login, atendimento, triagem, medico, medicacoes, almoxarifado, tv, admin)
