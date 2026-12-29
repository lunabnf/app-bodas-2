-- Revierte 20261229110000. BORRA los textos y precios guardados: exportarlos antes si hacen falta.
-- La web vuelve a los textos del código. No ejecutar como migración.
begin;
drop function public.save_platform_content(text,bigint,jsonb);
drop function public.get_platform_content(text);
drop table public.platform_content;
commit;
