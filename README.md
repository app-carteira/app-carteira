# Carteira

Aplicativo pessoal de finanças e orçamento, instalável e com uso sem internet. Os dados ficam no Supabase e em cada aparelho, nunca neste repositório.

- `core.js`: cálculos de saldos, faturas, agendados, orçamento e importação (OFX, QIF e CSV)
- `app.js`: telas
- `banco.js`: banco local e sincronização
- `config.js`: endereço do projeto e chave publicável (pública por definição)
- `sw.js`: uso sem internet; a versão em `V` muda a cada publicação
- `supabase/banco.sql`: tabelas e funções do banco
- `testes/core.test.js`: testes dos cálculos (`node testes/core.test.js`)
