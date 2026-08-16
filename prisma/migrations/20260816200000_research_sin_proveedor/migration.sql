-- El radar dejó de depender de un proveedor concreto.
--
-- La fuente `dropi_catalog` observaba sólo productos de Dropi, y ese filtro era
-- lo que dejaba el radar vacío para quien no lo tuviera conectado. Ahora observa
-- el catálogo entero, así que la clave pasa a ser genérica.
--
-- Se renombra en vez de crear una nueva para no perder el ajuste de confianza ni
-- el encendido/apagado que el cliente ya hubiera hecho. El `WHERE NOT EXISTS`
-- evita chocar con el UNIQUE(orgId, key) si alguna organización ya tuviera las
-- dos claves.

UPDATE "ResearchSourceConfig" AS origen
SET "key" = 'catalog_rotation'
WHERE origen."key" = 'dropi_catalog'
  AND NOT EXISTS (
    SELECT 1 FROM "ResearchSourceConfig" AS destino
    WHERE destino."orgId" = origen."orgId" AND destino."key" = 'catalog_rotation'
  );

DELETE FROM "ResearchSourceConfig" WHERE "key" = 'dropi_catalog';

UPDATE "ResearchSignal" SET "sourceKey" = 'catalog_rotation' WHERE "sourceKey" = 'dropi_catalog';

UPDATE "ResearchFactorConfig" SET "sourceKey" = 'catalog_rotation' WHERE "sourceKey" = 'dropi_catalog';

-- El job cambió de nombre junto con la fuente.
UPDATE "Job" SET "type" = 'research.scan.catalog' WHERE "type" = 'research.scan.dropi';
