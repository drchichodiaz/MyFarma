/**
 * Productos de la tienda en línea de Super Xtra que corresponden a cada medicamento del catálogo
 * (misma concentración y forma; sin combinaciones). Revisado a mano el 2026-12-02 (y el 2026-12-03
 * los 11 medicamentos que se agregaron por estar en Xtra) a partir de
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
  "atorvastatina-20-mg-tabletas": [
    "10579628", // Calox Atorvastatina 20 mg (unidad)
    "10572671", // Atorvastatina 20 mg x 30
    "10572672", // Atorvastatina Calox 20 mg
    "10572679", // Attor 20 mg
    "10573925", // Lipitor 20 mg
    "10580321", // Lipitor 20 mg (unidad)
  ],
  "atorvastatina-40-mg-tabletas": [
    "10572674", // Atorvastatina MK 40 mg x 30
    "10579643", // Calox Atorvastatina 40 mg (unidad)
    "10572673", // Atorvastatina Calox 40 mg x 30
  ],
  "rosuvastatina-10-mg-tabletas": [
    "10580257", // Rosuvastatina MK 10 mg (unidad)
    "10574438", // Ru 10 mg x 30
    "17371", // Rosuvastatina 10 mg x 28
    "10574421", // Rosuvastatina 10 mg x 30
    "10574424", // Rosuvastatina MK 10 mg x 28
    "10574419", // Rosugras 10 mg x 30
    "10579848", // Rosuvastatina La Santé 10 mg (unidad)
    "10581778", // Rosuvastatina Normon 10 mg x 28
    "10573154", // Crestor 10 mg x 30
  ],
  "rosuvastatina-20-mg-tabletas": [
    "10580070", // Rosuvastatina 20 mg (unidad)
    "10580258", // Rosuvastatina MK 20 mg (unidad)
    "10574422", // Rosuvastatina Normon 20 mg (unidad)
    "10574623", // Rosuvastatina 20 mg x 30
    "10574439", // Ru 20 mg x 30
    "10574425", // Rosuvastatina MK 20 mg x 28
    "17372", // Rosuvastatina 20 mg x 28
    "10579844", // Rosuvastatina La Santé 20 mg (unidad)
    "10574619", // Rosumed 20 mg x 20
    "10573155", // Crestor 20 mg
  ],
  "irbesartan-300-mg-tabletas": [
    "10572978", // Irbesartán Cinfa 300 mg (unidad)
    "10271", // Calox Irbesartán 300 mg x 14
    "10581777", // Irbesartán Normon 300 mg x 28
    "10580267", // Irbesartán 300 mg (unidad)
    "10573767", // Irbesartán MK 300 mg x 14
    "10573765", // Irbesartán Calox 300 mg (unidad)
    "10581586", // Irbesartán Cinfa 300 mg x 28
    "815", // Aprovel 300 mg x 14
    "10581406", // Aprovel 300 mg x 14
  ],
  "atenolol-100-mg-tabletas": [
    "10580063", // Atenolol 100 mg (unidad)
    "10572977", // Atenolol Cinfa 100 mg (unidad)
    "17345", // Calox Atenolol 100 mg x 30
    "10572667", // Atenolol C 100
    "10572668", // Atenolol Normon 100 mg x 30
    "10581815", // Atenolol Raven 100 mg x 30
    "10581746", // Atenolol Mintlab 100 mg x 20
  ],
  "furosemida-40-mg-tabletas": [
    "10573572", // Furosemida Cinfa 40 mg
    "10579671", // Furosemida Cinfa 40 mg (unidad)
    "10573574", // Furosemida MK 40 mg x 50
    "10573573", // Furosemida Kern Pharma 40 mg
  ],
  "clopidogrel-75-mg-tabletas": [
    "10579872", // Degregan 75 mg (unidad)
    "10581912", // Clopidogrel MK 75 mg x 30
    "866", // Plavix 75 mg x 14
    "10581856", // Plavix 75 mg x 14
  ],
  "glimepirida-2-mg-tabletas": [
    "10573637", // Glimepirida Denk 2 mg x 30
    "10579690", // Glimepirida Denk 2 mg (unidad)
  ],
  "gabapentina-300-mg-capsulas": [
    "10580339", // Apo-Gabapentina 300 mg (unidad)
    "10572619", // Apo-Gabapentina 300 mg x 30
    "10573580", // Gabapentina Normon 300 mg x 90
    "10580314", // Neurontin 300 mg (unidad)
    "10574125", // Neurontin 300 mg x 30
  ],
  "omeprazol-20-mg-capsulas": [
    "10574210", // Omeprazol 20 mg
    "16616", // Calox Omeprazol 20 mg x 28
    "17347", // Calox Omeprazol 20 mg x 28
    "13098", // Calox Omeprazol 20 mg x 28
  ],
};
