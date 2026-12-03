-- =====================================================================
-- Migration 019 — Sistema sem administrador
--
-- A equipe retirou o perfil de administrador e a aprovação do
-- nutricionista (02/12/2026). O nutricionista que se cadastra já entra no
-- painel. Esta migration desfaz no banco o que as migrations 005
-- (administrador) e 017 (aprovação do nutricionista) criaram:
--
--   1. apaga as contas do tipo administrador. Conteúdos educativos,
--      receitas e anotações escritos por elas são apagados junto, porque
--      essas tabelas usam ON DELETE RESTRICT e não há outro autor para
--      herdá-los;
--   2. apaga a tabela `administrador`;
--   3. apaga a coluna `nutricionista.aprovado_em`;
--   4. tira o valor 'administrador' do tipo `tipo_usuario`. O PostgreSQL
--      não remove valor de enum, então o tipo é recriado só com
--      'paciente' e 'nutricionista'.
--
-- Pode rodar de novo sem efeito: cada passo confere se ainda há o que
-- desfazer. Em banco novo o preparar-banco.mjs roda a 005 e a 017 depois do
-- schema.sql, e esta migration as desfaz logo em seguida.
-- =====================================================================

BEGIN;

-- `tipo::text` em vez do literal: o literal 'administrador' quebraria depois
-- que o valor sair do enum, numa segunda execução.
DELETE FROM anotacao_paciente
 WHERE id_autor IN (SELECT id_usuario FROM usuario WHERE tipo::text = 'administrador');
DELETE FROM receita
 WHERE id_autor IN (SELECT id_usuario FROM usuario WHERE tipo::text = 'administrador');
DELETE FROM conteudo_educativo
 WHERE id_autor IN (SELECT id_usuario FROM usuario WHERE tipo::text = 'administrador');
DELETE FROM usuario WHERE tipo::text = 'administrador';

DROP TABLE IF EXISTS administrador;

ALTER TABLE nutricionista DROP COLUMN IF EXISTS aprovado_em;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
          FROM pg_enum e
          JOIN pg_type t ON t.oid = e.enumtypid
         WHERE t.typname = 'tipo_usuario' AND e.enumlabel = 'administrador'
    ) THEN
        CREATE TYPE tipo_usuario_sem_admin AS ENUM ('paciente', 'nutricionista');
        ALTER TABLE usuario
            ALTER COLUMN tipo TYPE tipo_usuario_sem_admin
            USING tipo::text::tipo_usuario_sem_admin;
        DROP TYPE tipo_usuario;
        ALTER TYPE tipo_usuario_sem_admin RENAME TO tipo_usuario;
    END IF;
END $$;

COMMIT;
