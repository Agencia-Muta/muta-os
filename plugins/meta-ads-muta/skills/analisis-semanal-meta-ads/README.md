# Análisis semanal de Meta Ads

Skill de Claude para el análisis semanal de una cuenta de Meta Ads con el método de guardería, capilla y poda de Lisandro Ramos (Quiero Mis Redes), adaptado por Muta. Cómo se usa está en `SKILL.md`; el criterio, en `references/metodo-analisis.md`.

Necesita Node 18 o más (`node -v`) y los conectores de Meta Ads y, para el cruce de ventas, Google Analytics. Solo lee: no cambia nada en la cuenta.

Para verificar que anda, con una cuenta inventada y sin tocar datos reales:

```bash
node pruebas/probar.js
```

Tiene que terminar en "Todo OK".
