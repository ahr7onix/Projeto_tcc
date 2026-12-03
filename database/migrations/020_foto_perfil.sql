-- =====================================================================
-- Migration 020 — Foto de perfil
--
-- A foto fica no próprio banco, e não em arquivo: o disco do Render gratuito
-- é apagado a cada deploy. O app reduz a imagem para 400x400 antes de enviar,
-- então ela tem dezenas de KB; o CHECK barra qualquer coisa acima de 100 KB.
-- =====================================================================

BEGIN;

ALTER TABLE usuario ADD COLUMN IF NOT EXISTS foto BYTEA;
ALTER TABLE usuario ADD COLUMN IF NOT EXISTS foto_tipo VARCHAR(20);
ALTER TABLE usuario ADD COLUMN IF NOT EXISTS foto_atualizada_em TIMESTAMPTZ;

ALTER TABLE usuario DROP CONSTRAINT IF EXISTS chk_usuario_foto_tamanho;
ALTER TABLE usuario ADD CONSTRAINT chk_usuario_foto_tamanho
    CHECK (foto IS NULL OR octet_length(foto) <= 102400);

COMMIT;
