-- El estudio se guarda en el candidato del radar, no en una tabla aparte.
--
-- Son la misma cosa vista dos veces: estudias un producto para decidir si entra
-- al radar, y una vez dentro el estudio es lo que explica por qué está ahí.
-- Separarlos obligaría a mantener dos listas de productos y a reconciliarlas.
ALTER TABLE "ResearchProduct" ADD COLUMN "study" JSONB;
ALTER TABLE "ResearchProduct" ADD COLUMN "studiedAt" TIMESTAMP(3);
