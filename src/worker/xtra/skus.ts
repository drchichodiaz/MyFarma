/**
 * Productos de la tienda en línea de Super Xtra que corresponden a cada medicamento del catálogo
 * (misma concentración y forma; sin combinaciones). Revisado a mano el 2026-12-02 a partir de
 * `pnpm xtra:discover`. Un medicamento "hay" en una sucursal si hay existencia de cualquiera de sus
 * productos.
 *
 * No están en la tienda en línea de Xtra: metotrexato (oral e inyectable), hidroxicloroquina,
 * leflunomida, insulina glargina, glibenclamida y warfarina.
 */
export const XTRA_SKUS: Record<string, string[]> = {
  "acido-folico-5-mg-tabletas": [
    "10572473", // Ácido Fólico Lafsa 5 mg x 200
    "10573549", // Folitab 5 mg
  ],
  "sulfasalazina-500-mg-tabletas": [
    "10580098", // Azulfidine 500 mg (unidad)
    "10572698", // Azulfidine 500 mg x 100
  ],
  "prednisona-5-mg-tabletas": [
    "10581745", // Prednisona Mintlab 5 mg x 20
  ],
  "metformina-850-mg-tabletas": [
    "10579689", // Metformina Denk 850 mg (unidad)
    "10579905", // Glumet 850 mg (unidad)
    "10580249", // Metformina MK 850 mg (unidad)
    "11484", // Calox 850 mg x 28
    "10574020", // Metformina Denk 850 mg x 30
    "10573640", // Glisulin 850 mg x 30
    "10581551", // Apo-Metformina 850 mg x 30
  ],
  "losartan-50-mg-tabletas": [
    "10579904", // Zartan 50 mg (unidad)
    "10573951", // Losartán MK 50 mg x 20
    "10580246", // Losartán 50 mg (unidad)
    "10573952", // Losartán Calox 50 mg x 30
    "10579630", // Losartán Calox 50 mg (unidad)
    "10573953", // Losartán 50 mg x 20
    "10573933", // Lodestar 50 mg x 30
  ],
  "amlodipino-5-mg-tabletas": [
    "10580244", // Amlodipino MK 5 mg (unidad)
    "10572557", // Amlodipino 5 mg x 30
    "14241", // Norvasc 5 mg x 30
    "10579835", // La Santé 5 mg (unidad)
    "10574166", // Norvasc 5 mg x 30
  ],
  "enalapril-20-mg-tabletas": [
    "10579668", // Enalapril Cinfa 20 mg (unidad)
    "10579932", // Rowe 20 mg (unidad)
    "10579894", // Enalapril 20 mg (unidad)
    "10573364", // Enalapril Normon 20 mg (unidad)
    "17368", // Enalapril Cinfa 20 mg x 28
    "10573362", // Enalapril MK 20 mg x 30
  ],
  "levotiroxina-100-mcg-tabletas": [
    "10573448", // Eutirox 100 mcg x 50 (en la web dice "100Mg")
    "10574601", // Synthroid 100 mcg x 30
    "10577414", // Synthroid 100 mcg (unidad)
  ],
};
